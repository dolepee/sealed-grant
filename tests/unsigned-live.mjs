// Synthetic readiness path, never broadcast. Uses one public Multicall3 code read.
// Run from source with Node 26: node --experimental-test-module-mocks --test tests/unsigned-live.mjs
import {test,mock} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import '../portal-core/portal-core.js'
const {Interface,AbiCoder}=createRequire(new URL('../portal-core/package.json',import.meta.url))('ethers')
const many=new Interface(['function aggregate3((address,bool,bytes)[]) payable returns ((bool,bytes)[])'])
const one=new Interface(['function open(address,address,uint256,bytes32,bytes32)','function finish()'])
const address=n=>'0x'+n.repeat(40), bytes=n=>'0x'+n.repeat(64)
const now=Math.floor(Date.now()/1000)
const s={chainId:5042002,block:4,blockHash:bytes('0'),contract:address('1'),A:address('2'),B:address('3'),sponsor:address('4'),token:'0x3600000000000000000000000000000000000000',budget:'100000',escrowBalance:'100000',opens:now-10,expiry:now+300,now,phase:'OPENING',funded:true,done:false,entries:{A:{opened:'0',blob:bytes('b')},B:{opened:'100000',blob:bytes('c')}}}
const verified=(k,amount)=>({state:'verified',bid:{bidder:s[k],payee:s[k],amount,salt:bytes('a')}})
const r={s,plan:{kind:'RECOVER',missing:['A']},recovery:['A'],finish:false,complete:true,files:{A:verified('A','80000'),B:verified('B','100000')}}
let mode=''
const actual=await import('../independent.js')
mock.module('../independent.js',{namedExports:{
 ...actual,review:async contract=>{assert.equal(contract,s.contract);return r},
 pinned:async()=>({...s,block:5,done:mode==='done',entries:mode==='race'?{}:s.entries})
}})
const {prepare,router}=await import('../rescue.js')
test('synthetic live round: exact usable unsigned JSON; stale or bad calls yield no request',async()=>{
 const code=await actual.rpc('eth_getCode',[router,'latest'])
 const encode=values=>many.encodeFunctionResult('aggregate3',[values.map(v=>[true,v===null?'0x':AbiCoder.defaultAbiCoder().encode(['uint256'],[v])])])
 const expected=many.encodeFunctionData('aggregate3',[[[s.contract,false,one.encodeFunctionData('open',[s.A,s.A,80000,bytes('a'),bytes('b')])],[s.contract,false,one.encodeFunctionData('finish')]]])
 let checked=[]
 const read=async(method,params)=>{
  if(method==='eth_getCode'){assert.equal(params[0],router);return mode==='wrongCode'?'0x'+'00'.repeat(3808):code}
  if(method==='eth_getBlockByNumber')return {hash:mode==='fork'?bytes('9'):s.blockHash}
  assert.equal(method,'eth_call')
  const [tx,block]=params
  assert.equal(tx.to,router);assert.equal(tx.value,'0x0')
  const calls=many.decodeFunctionData('aggregate3',tx.data)[0]
  if(calls.length===1)throw Error(mode==='offline'?'READ_TEMPORARY':'CALL_REVERTED')
  if(calls.length===11)return encode([100000,20,40,30,null,null,1,0,80020,40,mode==='badPayment'?20029:20030])
  assert.equal(tx.data,expected)
  checked.push(block)
  return mode==='failedTip'&&block==='0x5'?'0x':encode([null,null])
 }
 const result=await prepare(s.contract,()=>{},read)
 assert.deepEqual(checked,['0x4','0x5'])
 assert.deepEqual(JSON.parse(JSON.stringify(result)).transaction,{chainId:'0x4cef52',to:router,value:'0x0',data:expected})
 assert.equal(result.winner,s.A)
 for(mode of ['wrongCode','fork','offline','badPayment','failedTip','race','done'])await assert.rejects(prepare(s.contract,()=>{},read))
})
