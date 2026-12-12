import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import '../portal-core/portal-core.js'
import {aggregate,unpack,deltas,opening,fresh,prepare,router,same} from '../rescue.js'
import {cases} from '../independent.js'
const {Interface,AbiCoder}=createRequire(new URL('../portal-core/package.json',import.meta.url))('ethers')
const one=new Interface(['function open(address,address,uint256,bytes32,bytes32)','function finish()'])
const many=new Interface(['function aggregate3((address,bool,bytes)[]) payable returns ((bool,bytes)[])'])
const address=n=>'0x'+n.repeat(40), bytes=n=>'0x'+n.repeat(64)
const s={chainId:5042002,block:4,blockHash:bytes('0'),contract:address('1'),A:address('2'),B:address('3'),sponsor:address('4'),token:address('5'),budget:'100000',escrowBalance:'100000',opens:200,expiry:500,now:300,phase:'OPENING',funded:true,done:false,entries:{A:{opened:'0',blob:bytes('b')},B:{opened:'100000',blob:bytes('c')}}}
const verified=(k,amount)=>({state:'verified',bid:{bidder:s[k],payee:s[k],amount,salt:bytes('a')}})
const r={s,plan:{kind:'RECOVER',missing:['A']},recovery:['A'],finish:false,complete:true,files:{A:verified('A','80000'),B:verified('B','100000')}}
const change=[100000n,20n,40n,30n,null,null,1n,0n,80020n,40n,20030n]
test('independent ethers ABI: same Round only; both calls required; no transfer approvals',()=>{
 const calls=opening(r)
 assert.deepEqual(calls,[[s.contract,one.encodeFunctionData('open',[s.A,s.A,80000,bytes('a'),bytes('b')])],[s.contract,one.encodeFunctionData('finish')]])
 assert.equal(aggregate(calls),many.encodeFunctionData('aggregate3',[calls.map(([to,data])=>[to,false,data])]))
 const flipped=structuredClone(r)
 flipped.s.entries.A.opened='80000';flipped.s.entries.B.opened='0';flipped.plan.missing=flipped.recovery=['B']
 assert.equal(opening(flipped)[0][1],one.encodeFunctionData('open',[s.B,s.B,100000,bytes('a'),bytes('c')]))
})
test('return data must be canonical, successful and complete',()=>{
 const shape=change.map(x=>x!==null)
 const body=change.map(x=>[true,x===null?'0x':AbiCoder.defaultAbiCoder().encode(['uint256'],[x])])
 const result=many.encodeFunctionResult('aggregate3',[body])
 assert.deepEqual(unpack(result,shape),change)
 body[4][0]=false
 for(const x of [many.encodeFunctionResult('aggregate3',[body]),result+'00',result.slice(0,-2),'0x',result.replace('0020','0040')])assert.throws(()=>unpack(x,shape))
})
test('reverts or unsupported roles, gaps, timing and changed state cannot become a rescue',()=>{
 for(const change of [v=>v.s.done=true,v=>v.s.phase='FINALIZED',v=>v.s.now=500,v=>v.s.now=199,v=>v.s.chainId=1,v=>v.s.A=router,v=>v.s.B=v.s.sponsor,v=>v.files.A.state='unavailable',v=>v.files.B.state='rejected',v=>v.files.A.bid.payee=s.B,v=>v.complete=false,v=>v.finish=true,v=>v.plan.missing.push('B'),v=>v.s.entries.A.opened='1',v=>v.s.entries.B.opened='0']){
  const copy=structuredClone(r);change(copy);assert.throws(()=>opening(copy))
 }
 fresh(s,300000)
 for(const clock of [120000,269000,331000,501000])assert.throws(()=>fresh(s,clock))
 assert.throws(()=>fresh({...s,now:411},411000))
 same(s,{...s,block:5})
 for(const patch of [{block:3},{blockHash:bytes('a')},{entries:{}},{expiry:501},{budget:'1'}])assert.throws(()=>same(s,{...s,...patch}))
})
test('four exact micro USDC deltas and completion, including a tie',()=>{
 assert.deepEqual(deltas(change,r).changes,['-100000','80000','0','20000'])
 for(const i of [0,1,2,3,6,7,8,9,10]){
  const v=[...change];v[i]+=1n;assert.throws(()=>deltas(v,r))
 }
 const tied=structuredClone(r);tied.files.A.bid.amount='100000'
 assert.equal(deltas([...change.slice(0,8),100020n,40n,30n],tied).winner,'A')
})
test('historical fixtures, invalid inputs and unsupported chain cannot receive an unsigned package',async()=>{
 for(const value of [cases.award.contract,cases.refund.contract,cases.refund.hash,'','0x01'])await assert.rejects(prepare(value),/NOT_LIVE/)
 await assert.rejects(prepare(s.contract,()=>{},async()=> '0x1'),/WRONG_CHAIN/)
})
test('derive both offers from Arc state; no duplicate, partial or stale plan',()=>{
 const both=structuredClone(r)
 both.s.entries.B.opened='0'
 both.plan.missing=['A','B'];both.recovery=['A','B']
 const calls=opening(both)
 assert.equal(calls.length,3)
 assert.deepEqual(calls.map(([to,data])=>[to,one.parseTransaction({data}).name]),[[s.contract,'open'],[s.contract,'open'],[s.contract,'finish']])
 assert.equal(aggregate(calls),many.encodeFunctionData('aggregate3',[calls.map(([to,data])=>[to,false,data])]))
 const values=[...change.slice(0,4),null,...change.slice(4)]
 assert.equal(deltas(values,both).paid,'80000')
 assert.throws(()=>deltas(change,both))
 for(const update of [q=>q.plan.missing.reverse(),q=>q.recovery.pop(),q=>q.recovery[1]='A',q=>q.files.B.state='unavailable',q=>q.s.entries.B.opened='100000',q=>q.s.entries.A.opened='80000']){
  const copy=structuredClone(both);update(copy);assert.throws(()=>opening(copy))
 }
 // B opens in transit: discard the prior state and re-derive only A.
 assert.throws(()=>same(both.s,s))
 assert.deepEqual(opening(r),[calls[0],calls[2]])
})
