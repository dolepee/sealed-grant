// A bounded Arc testnet rescue: one or two missing verified openings, then finish.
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
 const missing=['A','B'].filter(k=>s.entries[k].opened==='0')
 check(r.complete&&r.finish===false&&plan.kind==='RECOVER'&&missing.length>0&&
  [plan.missing,r.recovery].every(list=>list.length===missing.length&&list.every((k,i)=>k===missing[i])),'NOT_RECOVERABLE')
 for(const slot of ['A','B']){
  const f=files[slot],e=s.entries[slot]
  check(f.state==='verified'&&f.bid.bidder.toLowerCase()===s[slot]&&f.bid.payee.toLowerCase()===s[slot]&&BigInt(f.bid.amount)>0n&&BigInt(f.bid.amount)<=BigInt(s.budget),'UNVERIFIED')
  check(missing.includes(slot)||e.opened===f.bid.amount,'WRONG_OPENING')
 }
 const calls=missing.map(k=>[s.contract,call('open(address,address,uint256,bytes32,bytes32)',s[k],s[k],files[k].bid.amount,files[k].bid.salt,s.entries[k].blob)])
 return [...calls,[s.contract,call('finish()')]]
}
export function deltas(values,r){
 const {s,files}=r
 const a=BigInt(files.A.bid.amount),b=BigInt(files.B.bid.amount)
 const price=a<=b?a:b,budget=BigInt(s.budget)
 const changes=values.slice(-4).map((v,i)=>v-values[i])
 check(values[0]===BigInt(s.escrowBalance)&&values.length===10+r.recovery.length&&values.at(-5)===1n&&[-budget,a<=b?a:0n,b<a?b:0n,budget-price].every((v,i)=>changes[i]===v),'PAYMENT_MISMATCH')
 return {winner:a<=b?'A':'B',paid:String(price),returned:String(changes[3]),changes:changes.map(String)}
}
async function prove(r,read){
 const {s}=r,actions=opening(r),data=aggregate(actions)
 await pinRouter(s.block,read)
 const balances=[s.contract,s.A,s.B,s.sponsor].map(a=>[s.token,call('balanceOf(address)',a)])
 const observed=aggregate([...balances,...actions,[s.contract,call('done()')],...balances])
 const finish=actions.at(-1),shape=actions.map(()=>0)
 const [exact,measured]=await Promise.all([sendRead(data,s.block,read),sendRead(observed,s.block,read),refused(aggregate([finish]),s.block,read)])
 // If both were sealed, verify each partial attempt independently.
 if(actions.length===3)await Promise.all(actions.slice(0,2).map(one=>refused(aggregate([one,finish]),s.block,read)))
 unpack(exact,shape)
 const outcome=deltas(unpack(measured,[1,1,1,1,...shape,1,1,1,1,1]),r)
 check((await read('eth_getBlockByNumber',[tag(s.block),false])).hash===s.blockHash,'BLOCK_CHANGED')
 return {data,outcome,actions}
}
// For this documented synthetic case only. Never export historical calldata.
// Check the original registrations at the early and late control blocks too.
async function boundary(s,block,openedB,read){
 const n=tag(block)
 const [header,...slots]=await Promise.all([read('eth_getBlockByNumber',[n,false]),...['A','B'].map(k=>read('eth_call',[{to:s.contract,data:call('entries(address)',s[k])},n]))])
 check(Number(header.number)===block&&/^0x[a-f0-9]{64}$/i.test(header.hash),'BAD_BOUNDARY')
 for(const [i,k] of ['A','B'].entries()){
  const e=s.entries[k]
  check(slots[i].toLowerCase()==='0x'+[e.digest,e.blob,e.ciphertextSha256,i?openedB:0].map(word).join(''),'CHANGED_REGISTRATION')
 }
 return {block,blockHash:header.hash,now:Number(header.timestamp)}
}
export async function replay(progress=()=>{},read=rpc,load){
 const c=cases.refund
 const r=await review(c.contract,{block:76583089,progress,read,load})
 const {s,files}=r
 for(const f of [files.A,files.B]){
  if(f.state==='unavailable')throw Error(f.source==='Walrus'?'SOURCE_WALRUS':'SOURCE_BEACON')
  if(f.state==='rejected')throw Error('INVALID_FILE')
 }
 check(s.expiry-s.now===265&&s.now-s.opens===35&&r.recovery.join(',')==='A,B','WRONG_REPLAY')
 progress('Testing each price alone, then both openings and payment in one call…')
 const [proof,after]=await Promise.all([prove(r,read),pinned(c.contract,c.checkpoint+1,read)])
 check(after.done&&after.expiry===s.expiry&&after.entries.A.opened==='0'&&after.entries.B.opened===files.B.bid.amount,'NOT_REFUNDED')
 for(const k of ['A','B'])for(const field of ['digest','blob','ciphertextSha256'])check(after.entries[k][field]===s.entries[k][field],'CHANGED_REGISTRATION')
 progress('Checking the same registrations before release and after expiry…')
 const [early,late,receipt]=await Promise.all([boundary(s,76582989,0,read),boundary(s,c.checkpoint,files.B.bid.amount,read),verifySettlement({snapshot:after,hash:c.hash,rpc:read})])
 check(early.now===s.opens-15&&late.now===s.expiry+19,'WRONG_CLOCK')
 await Promise.all([pinRouter(early.block,read),pinRouter(late.block,read)])
 progress('Checking the missed deadline against the real refund…')
 // B really opened later. The stale three-call batch is no proof of expiry
 // on its own. Also test just the still missing A plus finish, and finish alone.
 const balance=[s.token,call('balanceOf(address)',s.sponsor)]
 const refund=aggregate([balance,[s.contract,call('finish()')],balance])
 const aOnly=aggregate([proof.actions[0],proof.actions.at(-1)])
 const [change]=await Promise.all([sendRead(refund,late.block,read),refused(proof.data,early.block,read),refused(proof.data,late.block,read),refused(aOnly,late.block,read)])
 const [before,,end]=unpack(change,[1,0,1])
 check(end-before===BigInt(s.budget),'LATE_REFUND_REFUSED')
 check(receipt.verified&&receipt.kind==='refund'&&receipt.block===after.block&&receipt.returnedMicroUSDC===s.budget,'UNPROVEN_REFUND')
 await Promise.all([s,early,late,after].map(async item=>check((await read('eth_getBlockByNumber',[tag(item.block),false])).hash===item.blockHash,'BLOCK_CHANGED')))
 return {s,early:early.block,expired:late.block,receipt,outcome:proof.outcome,files}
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
export async function prepare(contract,progress=()=>{},read=rpc,prior){
 check(/^0x[0-9a-f]{40}$/i.test(contract)&&!Object.values(cases).some(c=>c.contract===contract.toLowerCase()),'NOT_LIVE')
 const r=await review(contract,{progress,read})
 const {s}=r
 if(prior)same(prior,s)
 fresh(s)
 progress('Checking the required calls and measuring all four balances…')
 const {data,outcome}=await prove(r,read)
 const tip=await pinned(s.contract,undefined,read)
 same(s,tip)
 await pinRouter(tip.block,read)
 unpack(await sendRead(data,tip.block,read),Array(r.recovery.length+1).fill(0))
 check((await read('eth_getBlockByNumber',[tag(tip.block),false])).hash===tip.blockHash,'BLOCK_CHANGED')
 fresh(tip)
 return {format:'sealed-grant-unsigned-rescue-v2',round:s.contract,openings:[...r.recovery],winner:s[outcome.winner],paidMicroUSDC:outcome.paid,returnedMicroUSDC:outcome.returned,buyer:s.sponsor,expiryUTC:new Date(s.expiry*1000).toISOString(),checkedBlock:tip.block,blockHash:tip.blockHash,measuredBlock:s.block,
  warning:'Arc testnet only. Recheck state and simulate again before signing. Requires gas. If the state changes, discard this request and check again. Never retry a stale batch.',
  transaction:{chainId:'0x4cef52',to:router,value:'0x0',data}}
}
