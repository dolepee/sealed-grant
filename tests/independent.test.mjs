import assert from 'node:assert/strict'
import test from 'node:test'
import '../portal-core/portal-core.js'
import {review,decision,swapped,cases,pinned,simulate,rpc} from '../independent.js'
import {verifySettlement} from '../payout-check.js'
const state=(now,a,b)=>({funded:true,opens:100,expiry:200,now,budget:'100000',entries:{A:{opened:String(a)},B:{opened:String(b)}}})
const verified={A:{state:'verified'},B:{state:'verified'}}
test('before beacon, first second, expiry minus one, exact expiry and later',()=>{
 for(const [now,kind] of [[99,'WAIT_BEACON'],[100,'RECOVER'],[199,'RECOVER'],[200,'REFUND'],[201,'REFUND']])
  assert.equal(decision(state(now,0,100000),verified).kind,kind)
 for(const now of [100,199,200,201]){
  assert.deepEqual(decision(state(now,80000,100000)),{kind:'AWARD',winner:'A',paid:'80000',returned:'20000'})
  assert.equal(decision(state(now,80000,80000)).winner,'A')
  assert.equal(decision(state(now,90000,80000)).winner,'B')
 }
})
test('a locally readable price is not a timely onchain opening',()=>{
 const s=state(170,0,100000)
 assert.deepEqual(decision(s,verified),{kind:'RECOVER',missing:['A']})
 assert.equal(s.entries.A.opened,'0')
 assert.equal(decision(s,{A:{state:'rejected'},B:verified.B}).kind,'REJECT')
 for(const state of ['unavailable','absent','hash'])assert.equal(decision(s,{A:{state},B:verified.B}).kind,'WAIT_EVIDENCE')
 assert.equal(decision(s,{A:verified.A,B:{state:'unavailable'}}).kind,'WAIT_EVIDENCE')
 assert.equal(decision(null).kind,'UNKNOWN')
})
test('archive or network errors never become contract reverts',async()=>{
 let calls=0
 await assert.rejects(review(cases.award.contract,{block:76648729,read:async(m,p)=>{
  if(m==='eth_chainId')return '0x4cef52'
  assert.equal(m,'eth_getBlockByNumber');assert.equal(p[0],'0x'+(76648729).toString(16));calls++;throw Error('archive down')
 }}),/archive down/)
 assert.equal(calls,1)
 const s={contract:cases.award.contract,block:76648729}
 await assert.rejects(simulate(s,'finish()',[],async()=>{throw Error('timeout')}),/timeout/)
 assert.equal(await simulate(s,'finish()',[],async()=>{throw Error('CALL_REVERTED')}),false)
 assert.equal(await simulate(s,'finish()',[],async()=> '0x'),true)
 await assert.rejects(rpc('eth_sendRawTransaction',[]),/READ_ONLY/)
 await assert.rejects(pinned(s.contract,0),/INVALID_BLOCK/)
 await assert.rejects(review('not an address'),/INPUT/)
})
test('reject forged settlement before accepting any unsupported claim',async()=>{
 await assert.rejects(verifySettlement({snapshot:state(200,0,100000),hash:cases.award.hash}),/NOT_FINALIZED/)
 await assert.rejects(swapped({A:{},B:{}}),/NO_DISTINCT_OFFERS/)
})

test('batched getters follow RPC ids; incomplete and duplicate responses cannot pass',async()=>{
 const original=globalThis.fetch
 let mode='reverse',requests=0
 try{
  globalThis.fetch=async (url,opts)=>{
   assert.equal(url,'https://rpc.testnet.arc.io/')
   requests++
   const xs=JSON.parse(opts.body)
   assert.equal(xs.length,2)
   const rows=xs.map(x=>({jsonrpc:'2.0',id:x.id,result:x.params[0].data})).reverse()
   if(mode==='missing')rows.pop()
   if(mode==='duplicate')rows[1]=rows[0]
   if(mode==='busy')return new Response('busy',{status:429})
   return new Response(JSON.stringify(rows))
  }
  const read=()=>Promise.all(['0x11223344','0x22334455'].map(data=>rpc('eth_call',[{to:cases.award.contract,data},'0x100'])))
  assert.deepEqual(await read(),['0x11223344','0x22334455'])
  for(mode of ['missing','duplicate'])await assert.rejects(read(),/ARC_BATCH_UNAVAILABLE/)
  mode='busy';await assert.rejects(read(),/READ_LIMIT/)
  assert.equal(requests,4)
 }finally{globalThis.fetch=original}
})
test('a valid payment alone cannot attest to the opening caller or reconstructed quote',async()=>{
 const {actualCaller}=await import('../independent.js')
 const who=n=>'0x'+n.repeat(40),salt='0x'+'f'.repeat(64),buyer=who('1'),caller=who('4')
 const slots=['B','A'],s={contract:cases.award.contract,sponsor:buyer,A:who('2'),B:who('3'),opens:500,expiry:700,entries:{A:{blob:salt},B:{blob:salt}}}
 const files=Object.fromEntries(slots.map(k=>[k,{bid:{bidder:s[k],payee:s[k],amount:k==='A'?'80000':'100000',salt}}]))
 const heights=[76648729,76648973,76649166],ids=['0xf275845d8d82aad77b7085f9ad75ebac7258fa544a224b96c98e9c122d75220c','0xc4d32c274f3c0fac7b852a85e7e18359f59d498d0aa894edcf7032abcb6a981d',cases.award.hash]
 const paid={verified:true,hash:cases.award.hash,blockHash:'0x'+'c'.repeat(64)}
 const data=(i)=>{
  if(i===2)return SealedGrantPortalCore.hashScope('finish()').slice(0,10)
  const k=slots[i],bid=files[k].bid
  return SealedGrantPortalCore.hashScope('open(address,address,uint256,bytes32,bytes32)').slice(0,10)+[bid.bidder,bid.payee,bid.amount,bid.salt,s.entries[k].blob].map(v=>BigInt(v).toString(16).padStart(64,'0')).join('')
 }
 let mode='good'
 async function read(m,p){
  const i=m==='eth_getBlockByNumber'?heights.indexOf(Number(p[0])):ids.indexOf(p[0])
  assert(i!==-1)
  const hash='0x'+'abc'[i].repeat(64),from=mode==='buyer'?buyer:caller
  const tx={from,to:s.contract,value:'0x0',hash:ids[i],blockNumber:heights[i],blockHash:hash,input:mode==='altered'&&i===1?data(0):data(i)}
  return m==='eth_getBlockByNumber'?{number:heights[i],hash,transactions:[tx],timestamp:mode==='late'&&i===1?700:520+i}:{...tx,transactionHash:ids[i],transactionIndex:0,status:1}
 }
 assert.equal((await actualCaller(s,files,paid,read)).caller,caller)
 for(mode of ['buyer','altered','late'])await assert.rejects(actualCaller(s,files,paid,read),/CALLERS_NOT_DISTINCT|OPENING_NOT_MATCHED|WRONG_CALL_WINDOW/)
})

test('HTTP 200 absence, throttling and archive errors are distinct from reverts or contradictory data',async()=>{
 const {arcReader,transportIssue}=await import('../independent.js')
 const save=globalThis.fetch
 const ok={jsonrpc:'2.0',id:1}
 const error=(message,code=-32000)=>({...ok,error:{code,message}})
 const bad=error('execution reverted: missing trie node',3)
 try{
  for(const [method,reply,expected] of [
   ['block',{...ok,result:null},'ARC_HISTORY'],
   ['block',error('rate limit exceeded',-32005),'READ_LIMIT'],
   ['block',error('gateway timeout'),'READ_TEMPORARY'],
   ['batch',{...error('batch limit exceeded',-32600),id:null},'READ_LIMIT'],
   ['batch',[error('missing trie node')],'ARC_HISTORY'],
   ['batch',[error('historical state unavailable')],'ARC_HISTORY'],
   ['batch',[error('timeout')],'READ_TEMPORARY'],
   ['batch',[bad],false],['call',bad,false],['call',{...ok,result:null},false],
   ['batch',[{...error('timeout'),id:4}],false],
   ['batch',[{...error('timeout'),result:'0x05'}],false],
   ['batch',[],false],['block',{...error('timeout'),id:9},false],
   ['block',error('invalid opcode'),false],['block',error('unknown error'),false]
  ]){
   let count=0
   globalThis.fetch=async()=>{count++;return new Response(JSON.stringify(reply))}
   const read=arcReader()
   const fn=()=>method==='block'?read('eth_getBlockByNumber',['0x10',false]):read('eth_call',[{to:cases.refund.contract,data:method==='batch'?'0x11223344':'0xd56b2889'},'0x10'])
   await assert.rejects(fn(),e=>{
    assert.equal(transportIssue(e),Boolean(expected))
    if(expected)assert.equal(e.message,expected)
    return true
   })
   assert.equal(count,1)
  }
 }finally{globalThis.fetch=save}
})
