import './portal-core/portal-core.js'
import {review,swapped,cases} from './independent.js'
const [input,tag] = process.argv.slice(2)
const scenario=Object.hasOwn(cases,input)?cases[input]:null
try{
 const r=await review(scenario?.hash&&tag===undefined?scenario.hash:scenario?.contract||input||'',{block:tag===undefined?undefined:Number(tag)})
 const {s,files,payout,plan,finish,recovery,complete,historical}=r
 console.log(JSON.stringify({historical,chain:s.chainId,contract:s.contract,block:s.block,blockHash:s.blockHash,beacon:s.round,opened:[s.entries.A.opened,s.entries.B.opened],storage:[files.A.state,files.B.state],complete,plan,finish,recovery,escrow:s.escrowBalance,openingTrace:r.trace,payout}))
 if(!complete||s.done&&!payout)process.exitCode=2
 if(complete&&plan.kind==='AWARD'){
  const rejected=await swapped(files)
  if(!rejected)throw Error('QUOTE_SUBSTITUTION')
  console.log('Substituted quote rejected. No signatures or transactions.')
 }
}catch(e){console.error('Unverified:',e.message);process.exitCode=1}
