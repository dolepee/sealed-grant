// Read-only. No app API, wallet, signer, or transaction broadcast.
// The only user inputs are a public Round v2 address or Arc settlement transaction.
import {verifySettlement} from './payout-check.js'
const C=()=>globalThis.SealedGrantPortalCore
const requireOk=(v,m)=>{if(!v)throw Error(m)}
const address=v=>typeof v==='string'&&/^0x[0-9a-f]{40}$/i.test(v)
const TOKEN='0x3600000000000000000000000000000000000000',ZERO='0x'+'0'.repeat(64)
const tag=n=>'0x'+n.toString(16)
const keccak=v=>C().hashScope(v).slice(2)
const num=v=>{const n=Number(BigInt(v));requireOk(Number.isSafeInteger(n),'BAD_NUMBER');return n}
const decode=h=>Uint8Array.from(h.match(/../g),v=>parseInt(v,16))
async function sha(b){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')}
const aggregator='https://aggregator.walrus-testnet.walrus.space/v1/blobs/'
export const cases=Object.freeze({
 award:{contract:'0xb3f2db75e7f7e71f3785c6773bfa9ff73f752865',hash:'0xfa1056d718df3953a35027272e2963e75f10b1cc4f4be40c9dbda5b5a9e2b67f',checkpoint:76648729},
 refund:{contract:'0xad9969a2ba75ddccfdd122f1f0d3136161e79c61',hash:'0x72142f80da2f97f78b78c0640f6a3ad44208cb5d2f28d98f1a782e6888f60ebf',checkpoint:76583656}
})
// Retry a transient public read once. Never retry mismatches or reverted calls.
async function transient(read){
 try{return await read()}catch(e){
  if(!['TimeoutError','AbortError'].includes(e.name)&&!/fetch failed|Failed to fetch|network error|NetworkError|Load failed|READ_TEMPORARY/i.test(e.message))throw e
  await new Promise(r=>setTimeout(r,750))
  return read()
 }
}
function data(url,opts,cap){return transient(()=>fetchData(url,opts,cap))}
async function fetchData(url,opts,cap) {
 const r=await fetch(url,{...opts,cache:'no-store',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(14000)})
 if(r.status===429)throw Error('READ_LIMIT')
 if(r.status>=500)throw Error('READ_TEMPORARY')
 requireOk(r.ok&&r.body&&Number(r.headers.get('content-length'))<=cap,'READ_UNAVAILABLE')
 const reader=r.body.getReader(),chunks=[];let n=0
 while(true){const {done,value}=await reader.read();if(done)break;n+=value.length
 if(n>cap){await reader.cancel();throw Error('RESPONSE_TOO_LARGE')}chunks.push(value)}
 return new Uint8Array(await new Blob(chunks).arrayBuffer())
}
// An HTTP 200 can still be a provider refusal. Only explicit, well formed
// availability errors qualify. Never use an alternate to overrule evidence.
function refusal(x,method){
 if(x.result===null&&!('error' in x)&&['eth_getBlockByNumber','eth_getTransactionReceipt'].includes(method))return 'ARC_HISTORY'
 const e=x.error
 if(!e||!Number.isInteger(e.code)||typeof e.message!=='string'||'result' in x)return ''
 const m=e.message
 if(/revert|invalid opcode|out of gas|insufficient funds/i.test(m)||e.code===3)return ''
 if([429,-32005].includes(e.code)||/rate.?limit|too many requests|request limit|batch (size )?limit|batch too large|too many (items|calls) in batch/i.test(m))return 'READ_LIMIT'
 if(/missing trie node|historical (state|data) (is )?(not available|unavailable)|state (is )?(not available|unavailable)|header not found|pruned (state|history)|archive (data|state) (is )?(not available|unavailable)|block not found/i.test(m))return 'ARC_HISTORY'
 if(/timed? out|timeout|temporarily unavailable|no healthy upstream|service unavailable|server busy|gateway unavailable/i.test(m))return 'READ_TEMPORARY'
 return ''
}

// Coalesce simultaneous getter calls only. Responses are bound by RPC id,
// never by the order returned. A missing or duplicated answer fails the check.
export function arcReader(provider='arc'){
 requireOk(['arc','drpc'].includes(provider),'BAD_PROVIDER')
 const endpoint=provider==='drpc'?'https://arc-testnet.drpc.org/':'https://rpc.testnet.arc.io/'
let queued=[]
async function flush(){
 const items=queued;queued=[]
 const limit=10
 for(let i=0;i<items.length;i+=limit)await chunk(items.slice(i,i+limit))
}
async function chunk(items){
 try{
  const messages=items.map(({params},i)=>({jsonrpc:'2.0',method:'eth_call',params,id:i+1}))
  const b=await fetchData(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(messages)},1500000)
  const results=JSON.parse(new TextDecoder().decode(b))
  if(results?.jsonrpc==='2.0'&&results.id===null){
   const issue=refusal(results,'batch')
   if(issue)throw Error(issue)
  }
  requireOk(Array.isArray(results)&&results.length===items.length,'ARC_BATCH_UNAVAILABLE')
  const byId=new Map(results.map(x=>[x.id,x]))
  let unavailable=''
  const values=messages.map(m=>{
   const x=byId.get(m.id)
   requireOk(x?.jsonrpc==='2.0','ARC_BATCH_UNAVAILABLE')
   const issue=refusal(x,'eth_call')
   if(issue)unavailable=issue
   else requireOk(!('error' in x)&&typeof x.result==='string'&&/^0x[0-9a-f]+$/i.test(x.result),'ARC_BATCH_UNAVAILABLE')
   return x.result
  })
  if(unavailable)throw Error(unavailable)
  items.forEach((item,i)=>item.resolve(values[i]))
 }catch(e){for(const item of items)item.reject(e)}
}
return async function read(method,params) {
 requireOk(['eth_getBlockByNumber','eth_chainId','eth_getCode','eth_call','eth_getTransactionReceipt'].includes(method),'READ_ONLY')
 if(method==='eth_call'&&typeof params?.[0]?.data==='string'&&params[0].data.slice(2,10)!==keccak('finish()').slice(0,8)&&params[0].data.length<=74){
  return new Promise((resolve,reject)=>{
   if(!queued.length)queueMicrotask(flush)
   queued.push({params,resolve,reject})
  })
 }
 const b=await fetchData(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})},1500000)
 const x=JSON.parse(new TextDecoder().decode(b))
 requireOk(x?.jsonrpc==='2.0'&&x.id===1&&!(x.error&&x.result!=null),'ARC_UNAVAILABLE')
 if(x.error&&method==='eth_call'&&!('result' in x)&&/^execution reverted(?::|$)/i.test(x.error.message))throw Error('CALL_REVERTED')
 const issue=refusal(x,method)
 if(issue)throw Error(issue)
 requireOk(x.id===1&&!x.error&&x.result!=null,'ARC_UNAVAILABLE')
 return x.result
}
}
export const rpc=arcReader()
// Only transport failures may offer a new, independent provider check.
export function transportIssue(e){
 return ['TimeoutError','AbortError'].includes(e?.name)||/^(ARC_HISTORY|READ_LIMIT|READ_TEMPORARY|READ_UNAVAILABLE|Failed to fetch|fetch failed|Load failed|NetworkError.*)$/.test(e?.message)
}
// Public Round v2 bytecode mask from storage/receipt-core.mjs; every occurrence of each immutable must match.
const template={"bytes":3746,"sha":"f12412bc89176dd55cacdfee78cf07aed735e559d05adf26313e504934eb792a","offsets":[[906,2073,2565,2921,3087],[526,1846,1989,2487,3126],[867,1542,2285,2815],[320,1592,2340,2777],[423,1480,1902],[604,1155,2191],[692,1208,2398],[565,1037],[487,999],[731,1304,2035,2527,2684,3039,3163]]};
async function supportedRuntime(hex){
 if(!/^0x[a-f0-9]+$/i.test(hex)||hex.length!==template.bytes*2+2)return false
 const code=decode(hex.slice(2))
 for(const group of template.offsets){
  const first=code.slice(group[0],group[0]+32)
  for(const i of group){if(!first.every((b,j)=>b===code[i+j]))return false;code.fill(0,i,i+32)}
 }
 return (await sha(code))===template.sha
}
// Snapshot and schedule invariants from portal-server/arc.mjs. All reads pinned to one block.
export function calculatePhase(p){
 if(p.done)return 'FINALIZED';
 if(!p.funded)return p.now<p.cutoff?'AWAITING_FUNDING':'UNFUNDED_EXPIRED';
 if(p.now<p.cutoff)return 'REGISTRATION';
 if(p.now<p.opens)return 'LOCKED';
 if(Object.values(p.entries).every(x=>BigInt(x.opened)>0n))return 'AWARD_READY';
 return p.now<p.expiry?'OPENING':'REFUND_READY';
}
async function snapshot(contract,read){
 requireOk(address(contract),'INVALID_CONTRACT');contract=contract.toLowerCase();
 requireOk(BigInt(await read('eth_chainId',[]))===5042002n,'WRONG_CHAIN');
 const header=await read('eth_getBlockByNumber',['latest',false]), block=header.number;
 requireOk(/^0x[0-9a-f]{64}$/i.test(header.hash)&&/^0x[0-9a-f]+$/i.test(block),'INVALID_BLOCK');
 requireOk(await supportedRuntime(await read('eth_getCode',[contract,block])),'UNSUPPORTED_ROUND');
 async function call(to,sig,arg='',w=1){const x=await read('eth_call',[{to,data:'0x'+keccak(sig).slice(0,8)+arg},block]);requireOk(new RegExp('^0x[0-9a-f]{'+w*64+'}$','i').test(x),'INVALID_RPC_WORD');return x.toLowerCase();}
 const sigs=['token','sponsor','A','B','scope','budget','cutoff','openAt','expiry','beaconRound','funded','done'];
 const v=Object.fromEntries(await Promise.all(sigs.map(async s=>[s,await call(contract,s+'()')])));
 const addr=x=>{requireOk(/^0x0{24}[0-9a-f]{40}$/.test(x)&&BigInt(x)!==0n,'INVALID_ADDRESS');return '0x'+x.slice(-40);};
 const p={ok:true,chainId:5042002,contract,token:addr(v.token),sponsor:addr(v.sponsor),A:addr(v.A),B:addr(v.B),scope:v.scope,budget:BigInt(v.budget).toString(),funded:BigInt(v.funded)===1n,done:BigInt(v.done)===1n,cutoff:num(v.cutoff),opens:num(v.openAt),expiry:num(v.expiry),round:num(v.beaconRound),now:num(header.timestamp),block:num(block),blockHash:header.hash,entries:{}};
 requireOk(p.token===TOKEN&&p.A!==p.B&&p.scope!==ZERO&&BigInt(p.budget)>0n&&num(v.funded)<=1&&num(v.done)<=1&&(!p.done||p.funded),'INVALID_ROUND');
 requireOk(p.round>0&&1692803367+3*(p.round-1)===p.opens&&p.cutoff<p.opens&&p.opens<p.expiry,'INCONSISTENT_QUICKNET_SCHEDULE');
 const [dec,bal,...rows]=await Promise.all([call(TOKEN,'decimals()'),call(TOKEN,'balanceOf(address)',contract.slice(2).padStart(64,'0')),...['A','B'].map(slot=>call(contract,'entries(address)',p[slot].slice(2).padStart(64,'0'),4))]);
 p.escrowBalance=BigInt(bal).toString();requireOk(num(dec)===6&&(!p.funded||p.done||BigInt(p.escrowBalance)>=BigInt(p.budget)),'INVALID_ESCROW');
 ['A','B'].forEach((k,i)=>{const [digest,blob,ciphertextSha256,amount]=rows[i].slice(2).match(/.{64}/g).map(s=>'0x'+s);const opened=BigInt(amount).toString();requireOk(([digest,blob,ciphertextSha256].every(x=>x!==ZERO)||([digest,blob,ciphertextSha256,amount].every(x=>x===ZERO)))&&BigInt(opened)<=BigInt(p.budget),'INVALID_ENTRY');p.entries[k]={bidder:p[k],digest,blob,ciphertextSha256,opened};});
 requireOk((await read('eth_getBlockByNumber',[block,false])).hash===header.hash,'BLOCK_CHANGED_RETRY');
 p.phase=calculatePhase(p);return p;
}

export async function pinned(contract,block,read=rpc){
 requireOk(block===undefined||Number.isSafeInteger(block)&&block>0,'INVALID_BLOCK')
 const s=await snapshot(contract,(m,p)=>read(m,p.map(v=>v==='latest'&&block!==undefined?tag(block):v)))
 requireOk((block===undefined||s.block===block)&&s.funded,'UNFUNDED_OR_WRONG_BLOCK')
 return s
}
const slots=['A','B']
export function decision(s,files){
 if(!s?.funded)return {kind:'UNKNOWN'}
 const a=BigInt(s.entries.A.opened),b=BigInt(s.entries.B.opened),cap=BigInt(s.budget)
 if(s.now<s.opens)return {kind:'WAIT_BEACON'}
 if(a&&b)return {kind:'AWARD',winner:a<=b?'A':'B',paid:String(a<=b?a:b),returned:String(cap-(a<=b?a:b))}
 if(s.now>=s.expiry)return {kind:'REFUND',paid:'0',returned:String(cap)}
 const missing=slots.filter(k=>!BigInt(s.entries[k].opened))
 if(missing.some(k=>files?.[k]?.state==='rejected'))return {kind:'REJECT'}
 if(!slots.every(k=>files?.[k]?.state==='verified'))return {kind:'WAIT_EVIDENCE'}
 return {kind:'RECOVER',missing}
}
export function locator(blob){return btoa(String.fromCharCode(...decode(blob.slice(2)))).replaceAll('/','_').replaceAll('+','-').slice(0,43)}
async function evidence(s,k){
 const v=s.entries[k]
 if(v.blob===ZERO)return {state:'absent'}
 const id=locator(v.blob)
 let packet
 try{
  const bytes=await data(aggregator+id,{},16384)
  requireOk('0x'+await sha(bytes)===v.ciphertextSha256,'DIGEST_MISMATCH')
  if(s.now<s.opens||(!BigInt(v.opened)&&s.now>=s.expiry))return {state:'hash',id}
  packet={contract:s.contract,bidder:s[k],scope:s.scope,round:s.round,commitment:v.digest,ciphertextSha256:v.ciphertextSha256,ciphertext:bytes}
  const bid=await transient(()=>C().openBid(packet))
  requireOk(BigInt(bid.amount)<=BigInt(s.budget)&&(!BigInt(v.opened)||v.opened===bid.amount),'PRICE_MISMATCH')
  return {state:'verified',id,packet,bid}
 }catch(e){
  const reject=/DIGEST_MISMATCH|PRICE_MISMATCH|bid does not match|invalid armor|wrong release header|ciphertext digest mismatch/.test(e.message)
  return {state:reject?'rejected':'unavailable',id,source:packet?'Quicknet or the sealed offer':'Walrus'}
 }
}
export async function swapped(files){
 const a=files.A?.packet,b=files.B?.packet
 requireOk(a&&b&&a.bidder!==b.bidder&&a.ciphertextSha256!==b.ciphertextSha256,'NO_DISTINCT_OFFERS')
 try{await transient(()=>C().openBid({...a,ciphertext:b.ciphertext,ciphertextSha256:b.ciphertextSha256}))}
 catch(e){if(e.message==='bid does not match chain entry')return true;throw e}
 return false
}
// Dec 10 award: link the recovered plaintext to the actual later transactions.
// This checks distinct addresses, not different humans or original key custody.
const openedA='0xc4d32c274f3c0fac7b852a85e7e18359f59d498d0aa894edcf7032abcb6a981d'
const openedB='0xf275845d8d82aad77b7085f9ad75ebac7258fa544a224b96c98e9c122d75220c'
const openSig='open(address,address,uint256,bytes32,bytes32)'
function encode(signature,args=[]){
 return '0x'+keccak(signature).slice(0,8)+args.map(v=>BigInt(v).toString(16).padStart(64,'0')).join('')
}
function openingArgs(s,key,bid){return [bid.bidder,bid.payee,bid.amount,bid.salt,s.entries[key].blob]}
export async function actualCaller(s,files,payout,read=rpc){
 requireOk(payout?.verified&&payout.hash===cases.award.hash&&s.contract===cases.award.contract,'WRONG_TRACE')
 const chain=await Promise.all([
  [openedB,76648729,encode(openSig,openingArgs(s,'B',files.B.bid))],
  [openedA,76648973,encode(openSig,openingArgs(s,'A',files.A.bid))],
  [payout.hash,76649166,encode('finish()')]
 ].map(async ([hash,height,input])=>{
  const [receipt,header]=await Promise.all([read('eth_getTransactionReceipt',[hash]),read('eth_getBlockByNumber',[tag(height),true])])
  const tx=header.transactions?.[num(receipt.transactionIndex)]
  requireOk(num(header.number)===height&&num(receipt.blockNumber)===height&&receipt.blockHash===header.hash&&num(receipt.status)===1&&receipt.transactionHash===hash,'INVALID_CALL_RECEIPT')
  requireOk(tx?.hash===hash&&tx.blockHash===header.hash&&num(tx.blockNumber)===height&&tx.to===s.contract&&receipt.to===s.contract&&tx.from===receipt.from&&address(tx.from)&&BigInt(tx.from)!==0n&&BigInt(tx.value)===0n&&tx.input===input,'OPENING_NOT_MATCHED')
  const t=num(header.timestamp)
  requireOk(t>=s.opens&&(hash===payout.hash?header.hash===payout.blockHash:t<s.expiry),'WRONG_CALL_WINDOW')
  return {hash,height,caller:tx.from.toLowerCase(),time:t}
 }))
 const caller=chain[0].caller
 requireOk(chain.every(c=>c.caller===caller)&&![s.sponsor,s.A,s.B].includes(caller),'CALLERS_NOT_DISTINCT')
 return {caller,chain}
}
export async function simulate(s,signature,args=[],read=rpc){

 try {
  const result=await read('eth_call',[{to:s.contract,data:encode(signature,args)},tag(s.block)])
  requireOk(result==='0x','UNEXPECTED_RETURN')
  return true
 }catch(e){if(e.message==='CALL_REVERTED')return false;throw e}
}
export async function review(input,{block,progress=()=>{},read=rpc,load=evidence}={}){
 const value=input.trim().toLowerCase()
 requireOk(address(value)||/^0x[0-9a-f]{64}$/.test(value),'INPUT')
 progress('Checking the contract, roster and deadline on Arc…')
 const receipt=address(value)?null:await read('eth_getTransactionReceipt',[value])
 const contract=receipt?receipt.to:value
 requireOk(address(contract)&&(!receipt||block===undefined),'INPUT')
 const s=await pinned(contract,block,read)
 const hash=receipt?value:Object.values(cases).find(x=>x.contract===s.contract)?.hash
 progress('Fetching the registered quotes from Walrus and checking Arc transfers…')
 const [payout,...rows]=await Promise.all([
  s.done&&hash?verifySettlement({snapshot:s,hash,rpc:read}):null,...slots.map(k=>load(s,k))])
 const files={A:rows[0],B:rows[1]},plan=decision(s,files)
 const complete=slots.every(k=>files[k].state==='verified'||(plan.kind==='REFUND'&&!BigInt(s.entries[k].opened)&&['absent','hash'].includes(files[k].state)))
 if(payout)requireOk(payout.kind.toUpperCase()===plan.kind&&payout.paidMicroUSDC===plan.paid&&payout.returnedMicroUSDC===plan.returned,'SETTLEMENT_DISAGREEMENT')
 let trace=null
 if(s.contract===cases.award.contract&&payout?.hash===cases.award.hash&&complete){
  progress('Comparing both recovered quotes with the opening and payment calls on Arc…')
  trace=await actualCaller(s,files,payout,read)
 }
 let finish=null,recovery=[]
 if(!s.done){
  progress('Simulating permissionless actions at this block. No transaction will be sent.')
  finish=await simulate(s,'finish()',[],read)
  requireOk(finish===['AWARD','REFUND'].includes(plan.kind),'CONTRACT_DISAGREEMENT')
  if(plan.kind==='RECOVER'){
   for(const k of plan.missing){
    const b=files[k].bid
    requireOk(await simulate(s,openSig,openingArgs(s,k,b),read),'OPEN_REFUSED')
    recovery.push(k)
   }
  }
 }
 requireOk((await read('eth_getBlockByNumber',[tag(s.block),false])).hash===s.blockHash,'BLOCK_CHANGED')
 return {s,plan,payout,files,complete,finish,recovery,trace,historical:block!==undefined}
}
