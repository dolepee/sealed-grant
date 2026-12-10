'use strict';
const $=id=>document.getElementById(id),p=window.PROOF;
function link(label,k){let a=document.createElement('a'),v=p.transactions[k];if(!/^0x[0-9a-f]{64}$/.test(v.hash))throw Error('Malformed transaction');a.href='https://explorer.testnet.arc.io/tx/'+v.hash;a.textContent=label+' · block '+v.block.toLocaleString('en-US');return a}
$('supplier-checksum').textContent=p.supplierSha256;$('sponsor-checksum').textContent=p.sponsorSha256;$('storage-checksum').textContent=p.storageSha256;$('scope').textContent=p.bidScope;$('digest').textContent=p.scope;$('beacon').textContent=p.beaconRound;$('checksum').textContent=p.bundleSha256;
$('paid').append(link('Inspect award transfers','settle'));$('refund').append(link('Inspect separate full refund','refund'));$('registration').append(link('A registration','registerA'),' · ',link('B registration','registerB'));
for(const [title,text,k] of [
 ['01 / Funded','The sponsor set aside the full 0.10.','fundSuccess'],
 ['02 / Sealed','Each supplier registered before cutoff. The public commitment did not reveal its price.','registerB'],
 ['03 / First opening','B opened first. A read-only early finalize attempt reverted; A had not opened, and 0.10 remained in escrow. The transaction link records the opening, not the failed simulation.','openB'],
 ['04 / Second opening','A then opened at 0.08, below B’s 0.10. Opening alone was not payment.','openA'],
 ['05 / Settled','A separate finalized transaction paid A and returned the unused budget.','settle']]){
 const row=document.createElement('article'),h=document.createElement('h3'),body=document.createElement('p');h.textContent=title;body.textContent=text;row.append(h,body,link('Transaction',k));$('timeline').append(row)
}
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(p.bidScope);$('copied').textContent='Scope copied.'}catch{let range=document.createRange();range.selectNodeContents($('scope'));let sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);$('copied').textContent='Scope selected. Use your device’s Copy command.'}};
function price(){const v=$('price').value.trim();let msg='Illustrative amount only. Do not enter a real bid here.';
if(v){if(!/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(v))msg='Use a positive decimal amount, with up to six decimal places.';
else {let [w,f='']=v.split('.'),units=BigInt(w)*1000000n+BigInt(f.padEnd(6,'0'));msg=units<=0n?'Price must be greater than zero.':units>100000n?'Above the 0.10 cap. This price would be rejected.':'Within this round’s cap. Draft only; nothing has been sent.'}}
$('price-result').textContent=msg}
$('price').oninput=price;$('clear').onclick=()=>{$('price').value='';price();$('price').focus()};window.addEventListener('pageshow',()=>{$('price').value='';price()});window.addEventListener('pagehide',()=>{$('price').value=''});

const sourceRepo='https://github.com/dolepee/sealed-grant';
const sourceLink=document.createElement('a');
sourceLink.href=sourceRepo;
sourceLink.textContent='Source on GitHub';
document.querySelector('footer')?.append(' · ',sourceLink);
if(location.protocol==='http:'||location.protocol==='https:'){
 fetch('./release.json',{credentials:'omit',redirect:'error'})
  .then(res=>res.ok?res.json():null).then(release=>{
   if(release?.mode!=='read-only-testnet'||!/^[0-9a-f]{40}$/.test(release.commit))return;
   sourceLink.href=sourceRepo+'/tree/'+release.commit;
   sourceLink.textContent='Release source · '+release.commit.slice(0,7);
  }).catch(()=>{});
}
