// A bounded Arc testnet rescue: exactly one missing valid opening, then finish.
// No wallet APIs, approvals, signing, transactions or arbitrary calldata inputs.
import {rpc,review,cases,pinned} from './independent.js'
import {verifySettlement} from './payout-check.js'
export const router='0xca11bde05977b3631167028862be2a173976ca11'
const codeSHA='2756d7c52baee85cacb504f6ee1df7aad6809ac8d94a4a111d76991f90d36d6e'
const neutral='0x000000000000000000000000000000000000dead'
const check=(ok,reason)=>{if(!ok)throw Error(reason)}
const tag=n=>'0x'+n.toString(16)
function word(v){
 const x=BigInt(v)
 check(x>=0n&&x<(1n<<256n),'RANGE')
 return x.toString(16).padStart(64,'0')
}
function call(signature,...args){
 return globalThis.SealedGrantPortalCore.hashScope(signature).slice(0,10)+args.map(word).join('')
}
// Canonical ABI for a dynamic array of dynamic tuples. Offsets exclude the count.
function array(tuples){
 let at=32*tuples.length
 const offsets=tuples.map(t=>{const pos=word(at);at+=t.length/2;return pos})
 return word(32)+word(tuples.length)+offsets.join('')+tuples.join('')
}
export function aggregate(calls){
 return '0x82ad56cb'+array(calls.map(([to,data])=>{
  const hex=data.slice(2)
  return word(to)+word(0)+word(96)+word(hex.length/2)+hex.padEnd(Math.ceil(hex.length/64)*64,'0')
 }))
}
// Each result must be successful and either empty or exactly one word.
// Reject noncanonical offsets, trailing data, bad lengths or any failed inner call.
export function unpack(result,shape){
 let at=128+64*shape.length
 const values=shape.map(hasWord=>{
  const v=hasWord?result.slice(2+at+192,2+at+256):''
  at+=192+v.length
  return v
 })
 const canonical='0x'+array(values.map((v,i)=>word(1)+word(64)+word(shape[i]?32:0)+v))
 check(/^0x[0-9a-f]+$/i.test(result)&&result.toLowerCase()===canonical.toLowerCase()&&values.every((v,i)=>v.length===(shape[i]?64:0)),'BAD_MULTICALL_RESULT')
 return values.map(v=>v?BigInt('0x'+v):null)
}
async function pinRouter(block,read){
 const hex=await read('eth_getCode',[router,tag(block)])
 check(/^0x[0-9a-f]{7616}$/i.test(hex),'UNSUPPORTED_ROUTER')
 const hash=await crypto.subtle.digest('SHA-256',Uint8Array.from(hex.slice(2).match(/../g),x=>parseInt(x,16)))
 check(Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')===codeSHA,'UNSUPPORTED_ROUTER')
}
const sendRead=(data,block,read)=>read('eth_call',[{from:neutral,to:router,value:'0x0',data},tag(block)])
async function refused(data,block,read){
 try{await sendRead(data,block,read)}catch(e){if(e.message==='CALL_REVERTED')return;throw e}
 throw Error('EXPECTED_REFUSAL')
}
export function opening(r){
 const {s,plan,files}=r
 check(s.chainId===5042002&&s.funded&&!s.done&&s.phase==='OPENING'&&s.now>=s.opens&&s.now<s.expiry,'CLOSED')
 check(new Set([s.contract,s.A,s.B,s.sponsor,s.token,router,neutral]).size===7,'OVERLAPPING_ROLES')
 check(r.complete&&r.finish===false&&plan.kind==='RECOVER'&&plan.missing.length===1&&r.recovery.length===1&&r.recovery[0]===plan.missing[0],'NOT_RECOVERABLE')
 const k=plan.missing[0], b=files[k].bid
 for(const slot of ['A','B']){
  const f=files[slot],e=s.entries[slot]
  check(f.state==='verified'&&f.bid.bidder.toLowerCase()===s[slot]&&f.bid.payee.toLowerCase()===s[slot]&&BigInt(f.bid.amount)>0n&&BigInt(f.bid.amount)<=BigInt(s.budget),'UNVERIFIED')
  check(slot===k?e.opened==='0':e.opened===f.bid.amount,'WRONG_OPENING')
 }
 return [[s.contract,call('open(address,address,uint256,bytes32,bytes32)',s[k],s[k],b.amount,b.salt,s.entries[k].blob)],[s.contract,call('finish()')]]
}
export function deltas(values,r){
 const {s,files}=r
 const a=BigInt(files.A.bid.amount),b=BigInt(files.B.bid.amount)
 const price=a<=b?a:b,budget=BigInt(s.budget)
 const changes=values.slice(-4).map((v,i)=>v-values[i])
 check(values[0]===BigInt(s.escrowBalance)&&values[6]===1n&&[-budget,a<=b?a:0n,b<a?b:0n,budget-price].every((v,i)=>changes[i]===v),'PAYMENT_MISMATCH')
 return {winner:a<=b?'A':'B',paid:String(price),returned:String(changes[3]),changes:changes.map(String)}
}
async function prove(r,read){
 const {s}=r,actions=opening(r),data=aggregate(actions)
 await pinRouter(s.block,read)
 const balances=[s.contract,s.A,s.B,s.sponsor].map(a=>[s.token,call('balanceOf(address)',a)])
 const observed=aggregate([...balances,...actions,[s.contract,call('done()')],...balances])
 const [exact,measured]=await Promise.all([sendRead(data,s.block,read),sendRead(observed,s.block,read),refused(aggregate(actions.slice(1)),s.block,read)])
 unpack(exact,[0,0])
 const outcome=deltas(unpack(measured,[1,1,1,1,0,0,1,1,1,1,1]),r)
 check((await read('eth_getBlockByNumber',[tag(s.block),false])).hash===s.blockHash,'BLOCK_CHANGED')
 return {data,outcome}
}
// The only after-the-fact replay is this documented synthetic test fixture.
// Never export its calldata or offer to reopen a settled round.
export async function replay(progress=()=>{},read=rpc,load){
 const c=cases.refund
 const r=await review(c.contract,{block:76583091,progress,read,load})
 check(r.s.expiry-r.s.now===264&&r.recovery[0]==='A','WRONG_REPLAY')
 progress('Simulating opening and payment together. Checking the real refund receipt…')
 const [proof,after,late]=await Promise.all([prove(r,read),pinned(c.contract,c.checkpoint+1,read),read('eth_getBlockByNumber',[tag(c.checkpoint),false])])
 check(Number(late.number)===c.checkpoint&&Number(late.timestamp)>=r.s.expiry&&/^0x[a-f0-9]{64}$/i.test(late.hash),'WRONG_EXPIRED_STATE')
 check(after.done&&after.entries.A.opened==='0'&&JSON.stringify(after.entries)===JSON.stringify(r.s.entries)&&after.expiry===r.s.expiry,'NOT_REFUNDED')
 progress('Testing the same rescue after the deadline, before the actual refund…')
 await pinRouter(c.checkpoint,read)
 // Prove it was still unsettled at this late block: finish alone succeeds
 // and returns the whole budget to the buyer, but the original rescue reverts.
 const balance=[r.s.token,call('balanceOf(address)',r.s.sponsor)]
 const refund=aggregate([balance,[c.contract,call('finish()')],balance])
 const [receipt,change]=await Promise.all([verifySettlement({snapshot:after,hash:c.hash,rpc:read}),sendRead(refund,c.checkpoint,read),refused(proof.data,c.checkpoint,read)])
 const [before,,end]=unpack(change,[1,0,1])
 check(end-before===BigInt(r.s.budget),'LATE_REFUND_REFUSED')
 check(receipt.verified&&receipt.kind==='refund'&&receipt.block===after.block&&receipt.returnedMicroUSDC===r.s.budget,'UNPROVEN_REFUND')
 await Promise.all([r.s,{block:c.checkpoint,blockHash:late.hash},after].map(async s=>check((await read('eth_getBlockByNumber',[tag(s.block),false])).hash===s.blockHash,'BLOCK_CHANGED')))
 return {s:r.s,expired:c.checkpoint,receipt,outcome:proof.outcome,files:r.files}
}
export function fresh(s,clock=Date.now()){
 const now=Math.floor(clock/1000)
 check(s.phase==='OPENING'&&!s.done&&s.now>=s.opens&&now>=s.opens&&Math.abs(now-s.now)<=30&&s.expiry-Math.max(now,s.now)>=90,'STALE_OR_TOO_LATE')
}
export function same(a,b){
 for(const k of ['chainId','contract','sponsor','A','B','token','scope','budget','cutoff','opens','expiry','round','escrowBalance'])
  check(a[k]===b[k],'STATE_CHANGED')
 check(JSON.stringify(a.entries)===JSON.stringify(b.entries)&&b.block>=a.block&&(a.block!==b.block||a.blockHash===b.blockHash),'STATE_CHANGED')
}
// Re-fetch all evidence at the tip. Re-pin once more before returning the request.
// It is not a signed transaction; final inclusion and gas are never guaranteed.
export async function prepare(contract,progress=()=>{},read=rpc){
 check(/^0x[0-9a-f]{40}$/i.test(contract)&&!Object.values(cases).some(c=>c.contract===contract.toLowerCase()),'NOT_LIVE')
 const r=await review(contract,{progress,read})
 const {s}=r
 fresh(s)
 progress('Checking the two calls and measuring all four balances…')
 const {data,outcome}=await prove(r,read)
 const tip=await pinned(s.contract,undefined,read)
 same(s,tip)
 await pinRouter(tip.block,read)
 unpack(await sendRead(data,tip.block,read),[0,0])
 check((await read('eth_getBlockByNumber',[tag(tip.block),false])).hash===tip.blockHash,'BLOCK_CHANGED')
 fresh(tip)
 return {format:'sealed-grant-unsigned-rescue-v1',round:s.contract,opening:r.recovery[0],winner:s[outcome.winner],paidMicroUSDC:outcome.paid,returnedMicroUSDC:outcome.returned,buyer:s.sponsor,expiryUTC:new Date(s.expiry*1000).toISOString(),checkedBlock:tip.block,blockHash:tip.blockHash,measuredBlock:s.block,
  warning:'Arc testnet only. Recheck state and simulate again before signing. Requires gas. A competing opening or expiry can revert the entire batch.',
  transaction:{chainId:'0x4cef52',to:router,value:'0x0',data}}
}
