'use strict';
(()=>{
const $=id=>document.getElementById(id),C=()=>window.SealedGrantCore,slots=['A','B'],word=/^0x[0-9a-f]{64}$/i,addr=/^0x[0-9a-f]{40}$/i,zero=/^0x0+$/i,eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase(),require=(ok,msg)=>{if(!ok)throw Error(msg)},tx=/^0x[0-9a-f]{64}$/i;
let inv,s,account='',prepared=null,busy=false,epoch=0,slot=()=>slots.find(k=>eq(s?.[k],account)),fmt=n=>(BigInt(n)/1000000n)+'.'+(BigInt(n)%1000000n).toString().padStart(6,'0'),reg=k=>!zero.test(s.entries[k].digest),opened=k=>BigInt(s.entries[k].opened)>0n;
function invalidate(){epoch++;s=null;prepared=null;account='';$('price').value='';$('content').hidden=true;}
function params(){const p=new URLSearchParams(location.hash.slice(1));for(const k of ['contract','scope','terms'])require(p.getAll(k).length===1,'Open the complete invitation from your buyer.');const i=Object.fromEntries(p);require([...p.keys()].length===3&&addr.test(i.contract)&&!zero.test(i.contract)&&word.test(i.scope)&&i.terms.trim()&&new TextEncoder().encode(i.terms).length<=4096,'Invalid round invitation or terms.');require(C()&&eq(C().hashScope(i.terms),i.scope),'Terms fingerprint does not match this invitation, or verification is unavailable.');return i;}
async function api(path,args={},opt={}){const r=await fetch('/api/'+path+'?'+new URLSearchParams(args),{cache:'no-store',credentials:'same-origin',redirect:'error',...opt});require(r.ok,'Public service unavailable ('+r.status+'). No action confirmed.');return r;}
async function load(){const e=epoch,i=params(),raw=await(await api('round',{contract:i.contract})).json();require(e===epoch,'Round or account changed. Start again.');require(raw.ok===true&&raw.chainId===5042002&&eq(raw.contract,i.contract)&&eq(raw.scope,i.scope),'This deployment does not match the invitation and Arc testnet.');for(const k of ['sponsor','A','B','token'])require(addr.test(raw[k])&&!zero.test(raw[k]),'Invalid public roster or token.');require(!eq(raw.A,raw.B)&&word.test(raw.blockHash)&&typeof raw.funded==='boolean'&&typeof raw.done==='boolean'&&[raw.block,raw.now,raw.cutoff,raw.opens,raw.expiry,raw.round].every(v=>Number.isSafeInteger(v)&&v>0)&&raw.cutoff<raw.opens&&raw.opens<raw.expiry&&/^[1-9]\d*$/.test(raw.budget),'Unverified round fields.');for(const k of slots){const v=raw.entries?.[k];require(v&&eq(v.bidder,raw[k])&&[v.digest,v.blob,v.ciphertextSha256].every(x=>word.test(x))&&/^\d+$/.test(v.opened)&&[v.blob,v.ciphertextSha256].every(x=>zero.test(x)===zero.test(v.digest)),'Invalid public registration.');}inv=i;s=raw;if(window.SettlementRecord)window.SettlementRecord.render($('settlement'),s);return raw;}
const canBid=()=>s&&s.funded&&!s.done&&s.now<s.cutoff&&slot()&&!reg(slot()),canOpen=k=>s&&s.funded&&!s.done&&s.now>=s.opens&&s.now<s.expiry&&reg(k)&&!opened(k),canFinish=()=>s&&s.funded&&!s.done&&s.now>=s.opens&&(slots.every(opened)||s.now>=s.expiry),btn=(text,fn)=>{const b=document.createElement('button');b.textContent=text;b.onclick=()=>act(fn);return b};
// Same-tab journal. Only public registration metadata; never save an offer price, salt,
// plaintext, ciphertext, wallet signature, or signing material. No import from links or files.
const cacheKey=(v,k)=>'sg:upload:v1:'+v.contract.toLowerCase()+':'+k;
function journal(v,k,rec){
 const key=cacheKey(v,k);
 // Browser-local checksum detects accidental edits, not a malicious same-origin application.
 const payload=JSON.stringify([1,5042002,v.contract.toLowerCase(),k,v[k].toLowerCase(),v.scope.toLowerCase(),v.round,
 rec.state,rec.commitment,rec.ciphertextSha256,rec.blobId||null,rec.hash||null]);
 sessionStorage.setItem(key,JSON.stringify([payload,C().hashScope(payload)]));
 require(sessionStorage.getItem(key)!==null,'Cannot save progress in this tab. No new upload should be attempted.');
 return rec;
}
function resume(v,k){
 if(!k)return null;
 try{
 const raw=sessionStorage.getItem(cacheKey(v,k));if(raw===null)return null;
 const pair=JSON.parse(raw);require(Array.isArray(pair)&&pair.length===2&&eq(C().hashScope(pair[0]),pair[1]),'invalid');
 const d=JSON.parse(pair[0]),[version,chain,contract,slotId,bidder,scope,round,state,commitment,ciphertextSha256,blobId,hash]=d;
 require(d.length===12&&version===1&&chain===5042002&&eq(contract,v.contract)&&slotId===k&&eq(bidder,v[k])&&eq(scope,v.scope)&&round===v.round,'context');
 require(['uploading','uploaded','registering','sent'].includes(state)&&[commitment,ciphertextSha256].every(x=>word.test(x)&&!zero.test(x)),'record');
 require(state==='uploading'?blobId===null:word.test(blobId)&&!zero.test(blobId),'locator');require(state==='sent'?tx.test(hash):hash===null,'transaction');
 return {state,commitment,ciphertextSha256,blobId,hash};
 }catch{return {state:'blocked'};}
}
function progress(v,k,r){
 if(!r)return '';
 const e=v.entries[k];
 if(r.state==='blocked')return 'Saved upload information is unreadable or belongs to another round or wallet. Nothing will be uploaded or signed. Ask the operator to reconcile.';
 if(!zero.test(e.digest)){
  if(eq(e.digest,r.commitment)&&eq(e.ciphertextSha256,r.ciphertextSha256)&&(!r.blobId||eq(e.blob,r.blobId)))return 'Your saved offer matches the registration on Arc. Check your supplier receipt below.';
  return 'The onchain registration differs from your saved offer. Stop and contact the operator. Nothing will be sent.';
 }
 if(r.state==='uploading')return 'An upload was started but its result was not saved. Do not retry; ask the operator to reconcile storage. No Arc registration is confirmed.';
 if(r.state==='sent'||r.state==='registering')return 'Registration was requested but is not confirmed at this Arc block. Check your wallet and refresh. Do not resend.'+(r.hash?' Transaction: '+r.hash:'');
 if(v.done||!v.funded||v.now>=v.cutoff)return 'Your encrypted upload was saved, but registration is no longer available. An upload alone is not a bid.';
 return 'Encrypted upload saved in this tab. Resume the original registration; no second upload or payment is needed. Keep this tab open until Arc confirms.';
}
function receiptStatus(text,result=null){
 $('receiptStatus').textContent=text;
 const panel=$('receiptDetails');panel.hidden=!result;panel.open=false;
 $('receiptResult').textContent=result?JSON.stringify(result,null,2):'';
}
const receiptCopy={
 CIPHERTEXT_AND_HEADER_MATCH:'The encrypted file from Morse matches its Arc registration. Its time-lock header targets the scheduled opening round.',
 STORAGE_READ_UNAVAILABLE:'Morse could not return the file right now. This does not prove an invalid quote.',
 CIPHERTEXT_DIGEST_MISMATCH:'The file retrieved from Morse does not match its Arc registration.',
 NOT_REGISTERED_AT_BLOCK:'No registration was present at the Arc block checked.',
 UNEXPECTED_TIMELOCK_HEADER:'The file does not match the scheduled opening.',
 INVALID_TIMELOCK_ENVELOPE:'The retrieved file could not be verified as a sealed quote.',
 ENVELOPE_TOO_LARGE:'The retrieved file exceeds the verifier limit.'
};
let receiptQuery=0;
async function readReceipt(k){
 const q=++receiptQuery,e=epoch,contract=inv.contract;
 receiptStatus('Checking supplier '+k+' against Arc and Morse…');
 try{
  const r=await(await api('receipt',{contract,slot:k},{signal:AbortSignal.timeout(65000)})).json();
  if(q!==receiptQuery||e!==epoch)return;
  const matches=eq(r.contract,contract)&&r.slot===k&&r.decryptionAttempted===false&&Number.isSafeInteger(r.block)&&r.block>0;
  const outcome=matches&&Object.hasOwn(receiptCopy,r.status)?receiptCopy[r.status]:'The receipt could not be confirmed.';
  let source='';
  if(matches&&Object.hasOwn(receiptCopy,r.status)){
   const block='Arc block '+r.block.toLocaleString('en-US');
   if(r.status==='NOT_REGISTERED_AT_BLOCK')source=' Checked at '+block+'.';
   else if(typeof r.openedAtBlock==='boolean')source=' At '+block+', this quote '+(r.openedAtBlock?'had already been opened onchain.':'had not been opened onchain.');
   else source=' Opening status was not verified for '+block+'.';
   source+=' This check did not decrypt a quote.';
  }
  receiptStatus('Supplier '+k+': '+outcome+source,r);
 }catch{
  if(q===receiptQuery&&e===epoch)receiptStatus('Supplier '+k+': the receipt service is unavailable. Nothing was verified. Try again.');
 }
}
function draw(){if(!s)return;const k=slot();prepared=resume(s,k);$('resumeStatus').textContent=progress(s,k,prepared);$('content').hidden=false;$('terms').textContent=inv.terms;$('status').textContent='Terms matched the Arc contract at block '+s.block+'.';const facts=$('facts');facts.replaceChildren();const date=x=>new Date(x*1000).toISOString().replace('T',' ').replace('.000Z',' UTC');for(const [k,v] of Object.entries({'Maximum award':fmt(s.budget)+' test USDC','Sponsor':s.sponsor,'Round contract':s.contract,'Registration closes':date(s.cutoff),'Quotes open':date(s.opens),'Expiry':date(s.expiry),'Tie rule':'Supplier A wins if both valid prices are equal.'})){const a=document.createElement('dt'),b=document.createElement('dd');a.textContent=k;b.textContent=v;facts.append(a,b)}
$('identity').textContent=account?(slot()?'Supplier '+slot():'Public opener')+' · '+account:'Not connected';$('connect').hidden=!!account;$('offer').hidden=!canBid();$('register').hidden=!(canBid()&&prepared?.state==='uploaded');$('prepare').disabled=!!prepared||s.storageUpload!==true;$('price').disabled=!!prepared;$('stage').textContent=s.done?'Finalized. Inspect the public receipts below.':!s.funded?'Not funded. Ask the sponsor to fund before the cutoff.':s.now<s.cutoff?'Registration is open. Only the two rostered suppliers can register.'+(s.storageUpload===true?'':' Encrypted upload is unavailable here.') :s.now<s.opens?'Registration has closed. Wait for the scheduled beacon.':canFinish()?'The round can be finalized.': 'The opening window is active. Anyone can open a registered bid.';$('actions').replaceChildren();if(account){for(const k of slots)if(canOpen(k))$('actions').append(btn('Verify then open supplier '+k,()=>open(k)));if(canFinish())$('actions').append(btn(slots.every(opened)?'Review award in wallet':'Review sponsor refund in wallet',finish));}const rs=$('receipts');rs.replaceChildren();for(const k of slots){const p=document.createElement('p');p.textContent='Supplier '+k+' · '+(!reg(k)?'Not registered':opened(k)?'Opened':'Registered')+' · '+s[k];rs.append(p);if(reg(k)){const b=document.createElement('button');b.textContent='Check receipt '+k;b.onclick=()=>readReceipt(k);rs.append(b);}}}
async function act(fn){if(busy)return;busy=true;const e=epoch;try{$('actionStatus').textContent='';await fn();if(e===epoch)draw();}catch(err){if(e===epoch){s=null;prepared=null;$('content').hidden=true;$('status').textContent=(err.message||'Unable to verify')+' Refresh the public record before proceeding.';}}finally{busy=false;}}
let connectRequest=null;
async function wallet(prompt=false){
 const w=selected,e=epoch;require(w,'No compatible browser wallet found. You can still read receipts.');
 const req=prompt?{w,e,observed:null}:null;if(req)connectRequest=req;
 try{
  const a=(await w.request({method:prompt?'eth_requestAccounts':'eth_accounts'}))[0];
  require(addr.test(a)&&Number(BigInt(await w.request({method:'eth_chainId'})))===5042002,'Choose Arc testnet in your own wallet.');
  if(req){const current=(await w.request({method:'eth_accounts'}))[0];require(eq(a,current)&&(!req.observed||eq(a,req.observed)),'Wallet account changed. Reconnect.');}
  else require(eq(a,account),'Wallet account changed. Reconnect.');
  require(w===selected&&e===epoch,'Wallet changed. Reconnect.');return a;
 }finally{if(req&&connectRequest===req)connectRequest=null;}
}
async function gate(fn){const e=epoch;await load();await wallet();require(e===epoch&&fn(),'The round or your role no longer permits this action.');}
function challengeMessage(ch,{contract,slot,sha256,bidder}){const now=Math.floor(Date.now()/1000);require(ch.ok===true&&/^[a-f0-9]{48}$/.test(ch.nonce)&&Number.isSafeInteger(ch.expires)&&ch.expires>now&&ch.expires<=now+125,'Invalid upload challenge or clock mismatch.');const m=['Sealed Grant: upload one sealed quote (no transfer or contract signature).','Origin: '+location.origin,'Arc testnet: 5042002','Round contract: '+contract.toLowerCase(),'Roster: '+slot,'Bidder: '+bidder.toLowerCase(),'Ciphertext SHA-256: '+sha256.toLowerCase(),'Nonce: '+ch.nonce,'Expires (Unix seconds): '+ch.expires].join('\n');require(ch.message===m,'Unexpected wallet authorization message. Do not sign.');return m;}
async function prepare(){await gate(()=>canBid()&&s.storageUpload===true&&!resume(s,slot()));const v=$('price').value;require(/^(0|[1-9]\d*)(\.\d{1,6})?$/.test(v),'Enter a positive amount with at most six decimal places.');const [a,b='']=v.split('.'),n=BigInt(a)*1000000n+BigInt(b.padEnd(6,'0'));require(n>0n&&n<=BigInt(s.budget),'Offer exceeds the budget or is zero.');const e=epoch,loc=inv.contract,w=account,seal=await C().sealBid({contract:loc,bidder:w,scope:s.scope,terms:inv.terms,round:s.round,amountMicroUSDC:String(n)});require(e===epoch&&eq(account,w),'Wallet changed; start over.');const sh=seal.ciphertextSha256,k=slot(),ch=await(await api('upload-challenge',{contract:loc,slot:k,sha256:sh})).json();const message=challengeMessage(ch,{contract:loc,slot:k,sha256:sh,bidder:w});require(e===epoch,'Wallet changed; start over.');await gate(()=>canBid()&&s.storageUpload===true);const hex='0x'+Array.from(new TextEncoder().encode(message),x=>x.toString(16).padStart(2,'0')).join('');const sig=await selected.request({method:'personal_sign',params:[hex,w]});require(e===epoch&&/^0x[0-9a-f]{130}$/i.test(sig),'Authorization not signed.');const snap=s,started={state:'uploading',commitment:seal.commitment,ciphertextSha256:sh};journal(snap,k,started);const u=await(await api('envelope',{contract:loc,slot:k}, {method:'POST',headers:{'Content-Type':'application/octet-stream','X-Upload-Nonce':ch.nonce,'X-Upload-Signature':sig},body:new TextEncoder().encode(seal.ciphertext)})).json();require(u.ok===true&&word.test(u.blob)&&!zero.test(u.blob)&&eq(u.ciphertextSha256,sh),'Unverified upload.');const completed=journal(snap,k,{...started,state:'uploaded',blobId:u.blob});require(e===epoch,'Wallet changed; check the original wallet and round in this tab.');prepared=completed;$('price').value='';$('actionStatus').textContent='Ciphertext uploaded. Registration still needs your wallet approval.';}
async function announce(hash){require(tx.test(hash),'Wallet did not return a transaction hash.');$('actionStatus').textContent='Transaction sent: '+hash+'. Not confirmed by this desk. Refresh to see the public result.';}
async function register(){
 await gate(canBid);
 const snap=s,k=slot(),owner=account,r=resume(snap,k),provider=boundProvider();
 require(r?.state==='uploaded','No confirmed original upload is ready to register.');
 journal(snap,k,{...r,state:'registering'});let submitted=false;
 const guarded={request:async args=>{
  if(args.method==='eth_sendTransaction')submitted=true;
  return provider.request(args);
 }};
 try{
  const h=await C().sendRegister({provider:guarded,contract:snap.contract,bidder:owner,commitment:r.commitment,ciphertextSha256:r.ciphertextSha256,blobId:r.blobId});
  require(tx.test(h),'Uncertain wallet result. Check your wallet before proceeding.');
  journal(snap,k,{...r,state:'sent',hash:h});await announce(h);
 }catch(err){
  // Explicit EIP-1193 user rejection cannot have sent this request. Other wallet
  // errors after eth_sendTransaction may hide a broadcast, so leave it pending.
  if(!submitted||err?.code===4001)journal(snap,k,r);
  throw err;
 }
}
async function open(k){await gate(()=>canOpen(k));const v=s.entries[k],e=epoch,loc=inv.contract;const ciphertext=await(await api('envelope',{contract:loc,slot:k})).text();const bid=await C().openBid({contract:loc,bidder:s[k],scope:s.scope,round:s.round,commitment:v.digest,ciphertextSha256:v.ciphertextSha256,ciphertext});require(e===epoch,'Invitation changed.');await gate(()=>canOpen(k)&&eq(s.entries[k].digest,v.digest)&&eq(s.entries[k].blob,v.blob));await announce(await C().sendOpen({provider:boundProvider(),contract:loc,account,bid,blobId:v.blob}));}
async function finish(){await gate(canFinish);await announce(await C().sendFinish({provider:boundProvider(),contract:inv.contract,account}));}
$('refresh').onclick=()=>act(load);$('connect').onclick=()=>act(async()=>{await load();account=await wallet(true)});$('prepare').onclick=()=>act(prepare);$('register').onclick=()=>act(register);const reset=()=>{invalidate();++receiptQuery;receiptStatus('');$('actionStatus').textContent='';$('status').textContent='Round or wallet changed. Refresh the public record.'};// A different fragment is an entirely new invitation, not an in-page section.
 // Dispose old fetches, selected account, wallet callbacks and pending paints. The
 // fresh document loads the current invitation read-only; it never calls connect().
 // Same-tab upload journals survive; unresolved prior sends must still reconcile.
 addEventListener('hashchange',()=>{reset();location.reload();});
const registry=new Map(),byObject=new WeakMap(),picker=$('walletPicker');let selected=null,detach=()=>{},explicit=false,legacyID='',legacy=(()=>{try{return window.ethereum}catch{return null}})();
function boundProvider(){const owner=selected,e=epoch;return {request:async args=>{require(owner&&owner===selected&&e===epoch,'Wallet changed before approval.');const out=await owner.request(args);require(owner===selected&&e===epoch,'Wallet changed during approval; inspect your wallet before retrying.');return out;}};}
function choose(id,manual=false){
 const next=registry.get(id)?.p||null;explicit=manual;
 if(next!==selected){
  detach();selected=next;const owner=next;
  const handlers={
   accountsChanged:accounts=>{
    if(selected!==owner)return;
    const req=connectRequest,a=accounts?.[0];
    if(req?.w===owner&&req.e===epoch&&!account&&addr.test(a)&&(!req.observed||eq(req.observed,a))){req.observed=a;return;}
    reset();
   },
   chainChanged:()=>{if(selected===owner)reset();},
   disconnect:()=>{if(selected===owner)reset();}
  };
  for(const [event,fn] of Object.entries(handlers)){try{owner?.on?.(event,fn)}catch{}}
  detach=()=>{for(const [event,fn] of Object.entries(handlers)){try{owner?.removeListener?.(event,fn)}catch{}}};
  if(account||s||busy)reset();
 }
 picker.value=id||'';$('connect').disabled=!selected;
}
function paint(){const previous=selected;picker.replaceChildren(new Option('Select a wallet',''));for(const [id,x] of registry)picker.append(new Option(x.label,id));const cur=[...registry].find(([,v])=>v.p===previous)?.[0];if(cur&&(explicit||registry.size===1))picker.value=cur;else choose(registry.size===1?[...registry.keys()][0]:'');}
function announceWallet(ev){try{const {provider:p,info}=ev.detail;if(!p||typeof p.request!=='function'||typeof info?.name!=='string'||typeof info?.uuid!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(info.uuid))return;const id=info.uuid.toLowerCase();if(registry.has(id)||byObject.has(p)&&byObject.get(p)!==legacyID)return;if(legacyID){registry.delete(legacyID);legacyID='';}const name=info.name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,50)||'Unnamed wallet';registry.set(id,{p,label:name+' · '+id.slice(0,8)});byObject.set(p,id);paint();}catch{}}
picker.onchange=()=>{choose(picker.value,true);if(!s&&!busy)act(load)};addEventListener('eip6963:announceProvider',announceWallet);dispatchEvent(new Event('eip6963:requestProvider'));if(!registry.size&&legacy&&typeof legacy.request==='function'){legacyID='legacy';registry.set(legacyID,{p:legacy,label:'Browser wallet (legacy)'});byObject.set(legacy,legacyID);}paint();act(load);
})();
