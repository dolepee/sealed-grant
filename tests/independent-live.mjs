// Public reads only. No product API or wallet is allowed in this process.
import assert from 'node:assert/strict'
import '../portal-core/portal-core.js'
import {review,swapped,cases} from '../independent.js'
import {verifySettlement} from '../payout-check.js'
const orig=fetch, visited=new Set(), refused=[]
globalThis.fetch=async(url,o={})=>{
 const host=new URL(url).origin
 if(!['https://rpc.testnet.arc.io','https://api.drand.sh','https://aggregator.walrus-testnet.walrus.space'].includes(host) ||
 (host.includes('arc.io')?![JSON.parse(o.body)].flat().every(x=>['eth_call','eth_getBlockByNumber','eth_getTransactionReceipt','eth_chainId','eth_getCode'].includes(x.method)):(o.method||'GET')!=='GET')){
  refused.push(host);throw Error('unexpected read')
 }
 visited.add(host);return orig(url,{...o,redirect:'error'})
}
for(const [which,block,kind,finish] of [
 ['award',76647204,'WAIT_BEACON',false],
 ['award',76648729,'RECOVER',false],
 ['award',76649165,'AWARD',true],
 ['refund',76583656,'REFUND',true],
 ['award',undefined,'AWARD',null],
 ['refund',undefined,'REFUND',null]
]){
 const one=cases[which],r=await review(block?one.contract:one.hash,{block})
 assert.equal(r.plan.kind,kind);assert.equal(r.finish,finish)
 assert.equal(r.s.contract,one.contract)
 assert.equal(r.s.escrowBalance,block?'100000':'0')
 if(block){assert.equal(r.s.block,block);assert.equal(r.s.done,false)}
 if(kind==='WAIT_BEACON')assert.deepEqual([r.files.A.state,r.files.B.state],['hash','hash'])
 else assert(r.complete, JSON.stringify([kind,r.files.A.state,r.files.A.source,r.files.B.state,r.files.B.source]))
 if(kind==='RECOVER'){
  assert.deepEqual(r.recovery,['A']);assert.equal(r.s.entries.A.opened,'0')
  assert.equal(r.files.A.bid.amount,'80000')
 }
 if(kind==='REFUND'){
  assert.equal(r.s.entries.A.opened,'0');assert(!r.files.A.bid)
  assert.equal(r.files.B.bid.amount,'100000')
 }
 if(!block){
  assert.equal(r.payout.hash,one.hash)
  assert.equal(r.payout.paidMicroUSDC,which==='award'?'80000':'0')
  assert.equal(r.payout.returnedMicroUSDC,which==='award'?'20000':'100000')
 }
 if(!block&&which==='award'){
  assert.equal(r.trace.caller,'0xfe1f2395330ee8a286173b9330b5f972e765d0bc')
  assert.deepEqual(r.trace.chain.map(x=>x.height),[76648729,76648973,76649166])
  assert(await swapped(r.files))
  await assert.rejects(SealedGrantPortalCore.openBid({...r.files.A.packet,contract:cases.refund.contract}),/bid does not match chain entry/)
  const fake=structuredClone(r.s);fake.entries.A.opened='70000'
  const {rpc}=await import('../independent.js')
  await assert.rejects(verifySettlement({snapshot:fake,hash:one.hash,rpc}),/WRONG_EVENT|UNPROVEN_PAYOUT/)
  await assert.rejects(verifySettlement({snapshot:r.s,hash:cases.refund.hash,rpc}),/INVALID_RECEIPT/)
 }
 console.log('PASS',which,r.s.block,kind,'finish',finish,'payment',r.payout?.paidMicroUSDC||'not settled')
}
assert.equal(visited.size,3);assert.deepEqual(refused,[])
console.log('Only official Arc, Walrus and drand reads. No product API.')
