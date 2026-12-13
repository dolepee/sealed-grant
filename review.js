import {replay,prepare} from './rescue.js'
import {review,swapped,cases,arcReader,transportIssue} from './independent.js'
const $=id=>document.getElementById(id), out=$('result')
const money=n=>String(BigInt(n)/1000000n)+'.'+String(BigInt(n)%1000000n).padStart(6,'0').replace(/0{1,4}$/,'')
const stamp=n=>new Date(n*1000).toISOString().replace('T',' ').replace('.000Z',' UTC')
const explorer='https://explorer.testnet.arc.io/'
function add(tag,text,parent=out,cl=''){
 const element=document.createElement(tag)
 element.textContent=text; element.className=cl;parent.append(element);return element
}
function link(parent,label,url){
 const a=add('a',label,parent);a.href=url;a.rel='noreferrer';a.target='_blank'
}
function button(parent,label,fn,cl){
 const b=add('button',label,parent,cl)
 b.onclick=fn;return b
}
function fallback(input,block){
 add('p','No wallet action was taken. If this browser blocks direct reads, use the same verifier from this version of the source with Node 26:')
 if(/^0x([0-9a-f]{40}|[0-9a-f]{64})$/i.test(input))add('code','node check-round.mjs '+input+(block?' '+block:''))
}
function slot(card,k,r){
 const {s,files}=r, f=files[k],v=s.entries[k]
 add('small','SUPPLIER '+k,card)
 const recorded=BigInt(v.opened)>0n
 const amount=recorded?v.opened:f.bid?.amount
 const h=add('h3',amount?money(amount):'Not opened',card)
 if(amount)add('span',' test USDC',h)
 if(!recorded&&f.state==='verified')card.classList.add('found')
 const state={
  verified:recorded?'Opened on Arc. Matches Walrus.':'Recovered from Walrus. Not yet opened on Arc.',
  hash:'File verified. No opening recorded.',
  rejected:'The quote failed its checks. Do not rely on this file.',
  absent:'No quote was registered at this block.',
  unavailable:'Could not verify this quote through '+f.source+'. This does not prove it was missing.'
 }
 add('p',state[f.state],card)
}
function showRescue({s,outcome,early,expired,receipt,files}){
 out.className='';out.replaceChildren()
 const panel=add('div','',out,'verdict replay')
 add('p','REFUNDED ROUND · DEC 10 · ARC TESTNET',panel,'tag')
 add('h2','One caller could open both quotes.',panel)
 add('p','Neither price was open. One simulated call opened both and paid the lower bidder without the buyer or suppliers signing again. The real refund stands.',panel)
 const flows=add('div','',panel,'flows')
 for(const [label,paid,returned] of [['Actual refund',receipt.paidMicroUSDC,receipt.returnedMicroUSDC],['Simulated rescue',outcome.paid,outcome.returned]]){
  const col=add('div','',flows)
  add('small',label,col)
  add('span',' to A',add('strong',money(paid),col))
  add('small',money(returned)+' to buyer',col)
 }
 add('p','Test USDC · B received nothing in either case.',panel)
 const list=add('ol','',out,'steps')
 for(const [time,title,body] of [
  ['4m 25s left','Either quote alone: refused','Arc had no recorded price. Settlement failed with neither quote, with only A, and with only B.'],
  ['Same block','Open both and settle: accepted in simulation','This browser retrieved both Morse files from Walrus. The drand beacon unlocked A’s '+money(files.A.bid.amount)+' and B’s '+money(files.B.bid.amount)+'. Arc accepted all three steps together.'],
  ['After expiry','Too late for A: refused','In the actual round only B’s price was opened in time. A simulated attempt to add A after expiry failed. The buyer got the full refund.']
 ]){
  const item=add('li','',list)
  add('small',time,item);const content=add('div','',item)
  add('b',title,content);add('p',body,content)
 }
 const actions=add('div','',out,'next')
 button(actions,'See an actual award in another round',()=>run('award'),'primary')
 link(actions,'View the real refund ↗',receipt.explorer)
 actions.append(record.querySelector('.other-award').cloneNode(true))
 // Filing times are the dated record, not an extra claim about this recheck.
 const filings=record.querySelector('.register').cloneNode(true)
 filings.querySelector('h3').id='checkedFilings'
 filings.setAttribute('aria-labelledby','checkedFilings')
 out.append(filings)
 const d=add('details','')
 add('summary','Inspect the simulation and payment',d)
 add('p','This is a synthetic control. Both prices were still sealed at the starting block. The later real opening of B was not part of this simulation. The evidence does not establish intent.',d)
 add('p','Arc block '+s.block.toLocaleString('en-US')+' · '+stamp(s.now)+' · Expiry '+stamp(s.expiry)+'. A neutral address simulated open A, open B and finish together via Multicall3 eth_call. All three steps were required. An instrumented replay measured changes in the token balances, excluding gas.',d)
 add('code','Changes in micro USDC (escrow, A, B, buyer): '+outcome.changes.join(', '),d)
 add('p','At '+early.toLocaleString('en-US')+', 15 seconds before release, the same request reverted. At '+expired.toLocaleString('en-US')+', 19 seconds past expiry, B was already open. Both the original request and A plus settlement reverted. Settlement alone returned the entire budget in simulation, matching the actual refund at '+receipt.block.toLocaleString('en-US')+'.',d)
 link(d,'Round contract ↗',explorer+'address/'+s.contract)
 link(add('p','',d),'Supplier A · Morse file record ↗','https://suiscan.xyz/testnet/object/0x02dd2b483141defa25e758de414ae494c4a8a91dd403d74a9a74c8715063bc2d')
 add('code',s.contract,add('p','',d))
 for(const slot of ['A','B']){
  const row=add('p','Supplier '+slot+' · ',d)
  link(row,'Walrus ciphertext ↗','https://aggregator.walrus-testnet.walrus.space/v1/blobs/'+files[slot].id)
  add('code',' SHA256 '+s.entries[slot].ciphertextSha256,row)
 }
 add('p','Reproduce from the source: node check-rescue.mjs',d)
}
function planAction(actions,s){
 const note=add('p','Requires a separate testnet signer and gas. Changes before inclusion can invalidate the request. We do not sign or send.',out,'caution')
 button(actions,'Check and prepare an unsigned rescue',async e=>{
  if(busy)return
  const trigger=e.currentTarget
  trigger.disabled=true
  try{
   const request=await prepare(s.contract,msg=>{note.textContent=msg},undefined,s)
   if(!trigger.isConnected)return
   const json=JSON.stringify(request,null,2)
   note.textContent='Simulation only. Open '+request.openings.join(' and ')+', then settle. '+money(request.paidMicroUSDC)+' to '+request.winner+', '+money(request.returnedMicroUSDC)+' back to the buyer. '+request.warning
   const d=add('details','',out);d.open=true
   add('summary','Inspect the unsigned request',d)
   add('code',json,d)
   const a=add('a','Save unsigned JSON',add('p','',d))
   a.href='data:application/json;charset=utf-8,'+encodeURIComponent(json);a.download='arc-testnet-rescue.json'
   const discardAt=Math.min(Date.now()+30000,Date.parse(request.expiryUTC)-90000)
   const clear=()=>{if(d.isConnected){d.remove();note.textContent='Preview expired. Check the round again.';trigger.disabled=false}}
   setTimeout(clear,Math.max(0,discardAt-Date.now()))
   a.onclick=ev=>{if(Date.now()>=discardAt){ev.preventDefault();clear()}}
  }catch{note.textContent='No request prepared. Recheck the public record and time remaining. Discard any old request. At least 90 seconds and one or two missing openings are required.';trigger.disabled=false}
 },'primary')
}


function render(r,input,block){
 const {s,plan,payout,files,finish,historical,complete}=r
 out.replaceChildren()
 const ok=complete&&(!s.done||payout)
 out.className=ok?'':'warn'
 const verdict=add('div','',out,'verdict')
 add('p',(historical?'HISTORICAL SIMULATION':s.done?(s.contract===cases.refund.contract?'REFUNDED ROUND':s.contract===cases.award.contract?'AWARDED ROUND':'CLOSED ROUND'):'OPEN ROUND')+(payout?' · SETTLEMENT ':' · BLOCK ')+(payout?.block??s.block).toLocaleString('en-US'),verdict,'tag')
 const kind=plan.kind
 const title= !complete&&kind!=='WAIT_BEACON'?'Quote evidence incomplete.':
 s.done&&!payout?'Payment not verified':
 kind==='RECOVER'?(plan.missing.length===2?'Both quotes can be recovered.':'The missing quote can be recovered.'):
 kind==='WAIT_BEACON'?'Wait for the scheduled opening.':
 kind==='REFUND'?(payout?'The buyer got the full advance back.':'A refund is eligible.') :
 kind==='AWARD'?('Supplier '+plan.winner+(payout?' received the advance.':' qualifies for the advance.')):'No decision yet.'
 add('h2',title,verdict)
 if(historical&&kind==='RECOVER'&&complete)add('p','A’s quote was '+money(files.A.bid.amount)+' test USDC. The public beacon unlocked it with '+Math.floor((s.expiry-s.now)/60)+'m '+((s.expiry-s.now)%60)+'s left. No transaction was sent.',verdict)
 if(payout){
  const flows=add('div','',verdict,'flows')
  for(const [label,value] of [[kind==='AWARD'?'Paid to supplier '+plan.winner:'Paid to suppliers',plan.paid],['Back to buyer',plan.returned]]){
   const col=add('div','',flows)
   add('small',label,col)
   const price=add('strong',money(value),col)
   add('span',' test USDC',price)
  }
 }
 const grid=add('div','',out,'grid')
 for(const k of ['A','B'])slot(add('article','',grid),k,r)
 if(s.done&&!payout)add('p','The round closed. Paste its settlement transaction hash to check who was paid.')
 if(payout){
  const message=kind==='AWARD'?'Arc paid '+money(plan.paid)+' test USDC to '+plan.winner+' and returned '+money(plan.returned)+' to the buyer.':
   'Arc returned '+money(plan.returned)+' test USDC to the buyer. Neither supplier was paid.'
  add('p',message+' The payment receipt and transfer amounts match the contract rules.',out,'receipt')
  if(complete)out.lastChild.classList.add('sr-only')
  if(!complete)add('p','File evidence is incomplete. The payment alone cannot prove both quotes.',out,'caution')
  if(kind==='REFUND')add('p',s.contract!==cases.refund.contract?'At least one price was missing at expiry. Neither supplier could win.':'A’s price was never opened on Arc in time. B could not win alone, so the buyer got the full refund.')
  if(r.trace){
   add('p','A fourth address opened both quotes and settled the purchase. It was neither the buyer’s address nor either supplier’s.',out,'witness')
  }
  if(kind==='AWARD'&&complete&&s.entries.A.opened===s.entries.B.opened)add('p','The prices tied. The published rule gives A priority.')
 }
 if(!s.done){
  const when=historical?'At this block':'As of this block'
  if(kind==='RECOVER'&&historical&&complete)add('p','Arc refused to pay B alone but accepted a simulated opening of A’s quote without the buyer’s key.',out,'witness')
  else if(kind==='RECOVER'&&r.recovery.length===2)add('p','Both files verified. Arc accepted each opening separately in simulation. Settlement without the openings was refused.')
  else if(kind==='RECOVER')add('p',when+', the public beacon unlocked the registered offer for '+plan.missing.join(' and ')+'. Arc accepted a simulated opening without the buyer’s key. Settlement alone was refused.')
  else if(kind==='WAIT_BEACON')add('p','The opening window had not started at this block. Do not request a payment.')
  else if(kind==='AWARD'||kind==='REFUND')add('p',when+', the contract allowed settlement in simulation. '+money(plan.paid)+' to suppliers, '+money(plan.returned)+' back to the buyer in test USDC. No money moved in this check.')
  else add('p','No payout is eligible at this block. Do not confuse a failed read with an expired offer.')
  if(kind==='RECOVER'&&!historical)add('p','Anyone may submit a verified opening before expiry. Recheck the latest block first. This page does not sign or send.')
 }
 if(!complete&&kind!=='WAIT_BEACON')add('p','The contract record and file evidence are separate. Do not treat the full comparison as verified.')
 const actions=add('div','',out,'next')
 if(historical)button(actions,'Check what actually happened',()=>run(s.contract===cases.award.contract?'award':'refund'),'primary')
 else if(s.contract===cases.award.contract)button(actions,'Compare the refund',()=>run('refund'),'primary')
 else if(s.contract===cases.refund.contract&&payout)button(actions,'Can one caller open both quotes?',()=>run('rescue'),'primary')
 else if(kind==='RECOVER'&&complete&&[1,2].includes(r.recovery.length)&&s.expiry-s.now>=90)planAction(actions,s)
 else button(actions,'Compare the award',()=>run('award'),'primary')
 if(complete&&files.A.packet&&files.B.packet){
  const feedback=add('p','',out,'feedback');feedback.setAttribute('role','status')
  button(actions,'Try passing B’s quote off as A’s',async e=>{
   const b=e.currentTarget;b.disabled=true;feedback.textContent='Testing a local copy with B’s genuine file and matching hash…'
   try{feedback.textContent=await swapped(files)?'Rejected. The genuine file and hash belong to B, not A. A’s registration still binds it to its own offer. No record was changed.':'Unexpected result. Do not rely on this comparison.'}
   catch{feedback.textContent='Could not run the substitution test. A failed read is not a rejection.'}
   finally{b.disabled=false}
  })
 }
 if(payout)link(actions,'View Arc receipt ↗',payout.explorer)
 const d=add('details','')
 add('summary','Inspect the evidence',d)
 add('p','Checked at Arc block '+s.block.toLocaleString('en-US')+' · '+stamp(s.now)+' · Opening: '+stamp(s.opens)+' · Expiry: '+stamp(s.expiry),d)
 add('p','Escrow remaining: '+money(s.escrowBalance)+' test USDC. '+(finish===null?'':'Settlement simulation: '+(finish?'permitted.':'refused.')),d)
 link(d,'Round contract',explorer+'address/'+s.contract)
 add('code',s.contract,add('p','',d))
 add('code','Scope: '+s.scope,add('p','',d))
 if(r.trace){
  add('p','This address differs from the buyer and both suppliers. It does not prove separate human ownership or how the caller got the data.',d)
  add('code',r.trace.caller,d)
  for(const [i,tx] of r.trace.chain.entries())link(add('p','',d),['B opened','A opened','Settlement'][i]+' · '+stamp(tx.time),explorer+'tx/'+tx.hash)
 }
 if(payout&&!r.trace)link(add('p','',d),'Arc settlement · block '+payout.block,payout.explorer)
 add('p','Quicknet round: '+s.round,d)
 for(const k of ['A','B']){
  if(!files[k].id)continue
  link(add('p','',d),'Supplier '+k+' · encrypted Walrus file','https://aggregator.walrus-testnet.walrus.space/v1/blobs/'+files[k].id)
  add('code','Supplier: '+s[k]+' · Registered SHA256: '+s.entries[k].ciphertextSha256,d)
 }
 if(!complete&&kind!=='WAIT_BEACON'){button(actions,'Retry this check',()=>run(block?'recover':input));fallback(input,block)}
 if(payout){
  const copy=button(actions,'Copy check link',async()=>{
   const url=new URL(location.href);url.hash=payout.hash
   try{await navigator.clipboard.writeText(url.href);copy.textContent='Link copied'}
   catch{add('code',url.href);copy.disabled=true}
  })
 }
}
let busy=false
const record=$('record'),checkRescue=$('checkRescue'),live=$('readStatus')
function preview(){
 if(busy)return
 document.querySelector('.intro').hidden=true
 document.querySelector('.running-title').hidden=false
 document.body.classList.add('started')
 if(location.hash!=='#rescue')history.replaceState(null,'','#rescue')
 for(const b of document.querySelectorAll('.choices button'))b.setAttribute('aria-pressed',String(b.id==='rescue'))
 out.hidden=true;out.replaceChildren();record.hidden=false
 live.textContent='Optional check with Arc testnet, Walrus and drand. No wallet or signature.'
 window.scrollTo(0,0)
}
async function runReplay(provider='arc'){
 if(busy)return
 busy=true
 const controls=document.querySelectorAll('.choices button, #lookup button, #checkRescue')
 controls.forEach(b=>b.disabled=true)
 const label=provider==='arc'?'Arc’s public RPC':'dRPC for Arc testnet'
 live.replaceChildren()
 const message=add('p','Starting a fresh check…',live)
 add('progress','',live).setAttribute('aria-label','Checking the public record')
 add('p','Using '+label+'. The figures above are still the recorded example.',live)
 if(live.getBoundingClientRect().bottom>innerHeight)live.scrollIntoView({block:'center'})
 try{
  const result=await replay(text=>{message.textContent=text},arcReader(provider))
  showRescue(result)
  live.replaceChildren()
  out.querySelector('.tag').textContent='RECHECKED NOW · '+(provider==='arc'?'ARC PUBLIC RPC':'DRPC ON ARC TESTNET')+' · HISTORICAL SIMULATION'
  record.hidden=true;out.hidden=false;out.focus({preventScroll:true})
  window.scrollTo(0,0)
 }catch(e){
  live.replaceChildren()
  add('b',e.message==='READ_LIMIT'?(provider==='arc'?'Arc’s public connection is busy.':'dRPC is busy.'):'Live check not verified.',live)
  const transport=transportIssue(e)
  const reason={
   READ_LIMIT:'The provider limited this request. This is not a failed quote check.',
   ARC_HISTORY:label+' could not supply the historical block or state.',
   ARC_BATCH_UNAVAILABLE:label+' did not return a complete, valid set of contract reads.',
   ARC_UNAVAILABLE:label+' did not return a valid RPC response.',
   WRONG_CHAIN:'This was not Arc testnet.',
   UNSUPPORTED_ROUND:'The Round contract could not be matched to the supported version.',
   SOURCE_WALRUS:'A registered file could not be retrieved from Walrus.',
   SOURCE_BEACON:'The beacon or sealed offer could not be verified.',
   INVALID_FILE:'A file did not match the registration. Do not rely on it.',
   CALL_REVERTED:'A required simulated action reverted.',
   EXPECTED_REFUSAL:'A control that should have failed did not revert.'
  }
  const why=reason[e.message]||(transport?label+' did not finish the read.':'The evidence or simulation could not be confirmed.')
  add('p',why+' The recorded example is still visible. No new result was inferred.',live)
  add('small','Stopped at: '+message.textContent,live)
  if(transport&&provider==='arc'){
   button(live,'Restart with dRPC',()=>runReplay('drpc'),'primary')
   add('p','This repeats the full check through a second public Arc provider. Nothing is signed.',live)
  }
  live.focus({preventScroll:true})
  if(live.getBoundingClientRect().bottom>innerHeight||live.getBoundingClientRect().top<0)live.scrollIntoView({block:'center'})
 }finally{
  busy=false;controls.forEach(b=>b.disabled=false)
 }
}
checkRescue.onclick=()=>runReplay()
checkRescue.disabled=false
$('rescue').onclick=preview

async function run(id){
 if(busy)return
 if(id==='rescue')return preview()
 record.hidden=true
 busy=true
 const block=id==='recover'?cases.award.checkpoint:undefined
 const input=block?cases.award.contract:Object.hasOwn(cases,id)?cases[id].hash:id
 const buttons=document.querySelectorAll('.choices button, #lookup button')
 document.querySelector('.intro').hidden=true
 document.querySelector('.running-title').hidden=false
 document.body.classList.add('started')
 const destination=['award','recover','refund','rescue'].includes(id)||/^0x[a-f0-9]{64}$/i.test(id)?'#'+id:location.pathname
 if(location.hash!==destination)history.replaceState(null,'',destination)
 for(const b of buttons){b.disabled=true;b.setAttribute('aria-pressed',String(b.id===id))}
 out.hidden=false;out.className='pending';out.replaceChildren();out.focus({preventScroll:true})
 const status=add('div','',out,'verdict')
 add('div',block?'HISTORICAL SIMULATION · DEC 10':id==='refund'?'REFUNDED ROUND · DEC 10':id==='award'?'RECORDED AWARD · DEC 10':'PUBLIC RECORD',status,'tag')
 add('h2',block?'Can A’s quote still count?':id==='award'?'Who got the advance?':id==='refund'?'Was the advance returned?':'Checking the record',status)
 const loading=add('p','Connecting to public sources…',status)
 add('progress','',out).setAttribute('aria-label','Reading public evidence')
 add('p','Your browser checks Arc, Walrus and drand directly. Public networks may take a moment to respond. Nothing is signed or sent.',out,'hint')
 window.scrollTo(0,0)
 try{
  if(!globalThis.SealedGrantPortalCore?.openBid)throw Error('BUNDLE_MISSING')
  const r=await review(input,{block,progress:message=>{loading.textContent=block&&message.startsWith('Fetching')?'Retrieving the encrypted quotes from Walrus and checking their prices…':message}})
  render(r,input,block)
 }catch(e){
  out.className='warn';out.replaceChildren()
  add('h2','Not verified.')
  add('p',e.message==='READ_LIMIT'?'The public Arc endpoint is busy. Wait a minute before checking again. No payment conclusion was drawn.':e.message==='BUNDLE_MISSING'?'The local verification bundle is missing. Serve the full extracted source including portal-core/portal-core.js.':e.message==='INPUT'?'Enter a Round v2 address or settlement transaction hash.':block?'The historical Arc state or simulation could not be confirmed. No result was inferred.':'Could not verify this round and payment on Arc testnet. Check the identifier, network and receipt.')
  button(out,'Retry this check',()=>run(id),'primary')
  fallback(input,block)
 }finally{
  busy=false;for(const b of buttons)b.disabled=false
  if(out.getBoundingClientRect().top<0)out.scrollIntoView({block:'start'})
 }
}
for(const id of ['award','refund','recover'])$(id).onclick=()=>run(id)
$('lookup').onsubmit=e=>{e.preventDefault();run($('input').value.trim())}
const start=location.hash.slice(1)
// The Worker also serves this page at /. Keep bookmarks to the former desk.
const deskIds='main question rule verify-outcomes compare-title outcome paid buyer sponsor-checksum newround checklist supplier-download supplier-checksum supply scope copy copied digest price clear price-result beacon registration verify timeline storage-checksum checksum'.split(' ')
if(location.pathname==='/'&&deskIds.includes(start)){
 const desk=new URL(location.href)
 desk.pathname='/index.html'
 location.replace(desk.href)
}
else if(start==='lookup'){record.hidden=true;$('own').open=true;$('input').focus()}
else if(!start||start==='rescue')preview()
else if(['award','refund','recover'].includes(start))run(start)
else if(/^0x[0-9a-f]{64}$/i.test(start)){$('own').open=true;$('input').value=start;run(start)}
