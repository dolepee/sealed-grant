/* Browser integration, strict mock network and unsigned provider only. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const w=n=>'0x'+n.repeat(64),addr=n=>'0x'+n.repeat(40),A=addr('a'),B=addr('b'),ct=addr('c'),h=w('4'),digest=w('3'),blob=w('2'),zero=w('0'),terms='Two suppliers, one brief.',origin='https://desk.test';
test('confirmed upload resumes after rejection and reload; mismatched, unknown and pending records never resend',async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true});
try{
const p=await browser.newPage(),clock=Math.floor(Date.now()/1000),scope=w('7'),empty=bidder=>({bidder,digest:zero,blob:zero,ciphertextSha256:zero,opened:'0'});
const data={ok:true,chainId:5042002,contract:ct,token:A,sponsor:ct,A,B,scope,budget:'100000',funded:true,done:false,now:clock,cutoff:clock+600,opens:clock+700,expiry:clock+1400,round:10,block:100,blockHash:w('f'),storageUpload:true,entries:{A:empty(A),B:empty(B)}};
let uploads=0,sends=0,unknown=false;
await p.exposeFunction('registerRequested',()=>{sends++});
await p.addInitScript(({A,scope,terms,h,digest})=>{
 window.signs=0;window.mode='accept';window.current=A;window.received=null;
 window.ethereum={request:async({method})=>{
  if(method==='eth_chainId')return '0x'+(5042002).toString(16);
  if(method==='eth_requestAccounts'||method==='eth_accounts')return [window.current];
  if(method==='personal_sign'){window.signs++;return '0x'+'a'.repeat(130);}
  if(method==='eth_sendTransaction'){await window.registerRequested();if(window.mode==='cancel')throw Object.assign(Error('Supplier cancelled in wallet'),{code:4001});if(window.mode==='unknown')throw Error('Lost wallet response');return h;}
  throw Error('No other wallet operations allowed');
 }};
 window.SealedGrantCore={hashScope:t=>t===terms?scope:'tag:'+t,sealBid:async()=>({commitment:digest,ciphertextSha256:h,ciphertext:'ENCRYPTED_FIXTURE'}),sendRegister:async ({provider,...rest})=>{window.received=rest;return provider.request({method:'eth_sendTransaction'});}};
},{A,scope,terms,h,digest});
await p.route('**/*',async r=>{
 const u=new URL(r.request().url());assert.equal(u.origin,origin);const f=u.pathname.slice(1),j=o=>r.fulfill({json:o});
 if(['portal.html','portal.js','portal.css','settlement.js','logo.svg','favicon.svg'].includes(f))return r.fulfill({path:path.join(__dirname,f)});
 if(f==='portal-core.js')return r.fulfill({contentType:'application/javascript',body:'/* mock */'});
 if(f==='api/round')return j(data);
 if(f==='api/upload-challenge'){const nonce='a'.repeat(48),expires=clock+100;return j({ok:true,nonce,expires,message:['Sealed Grant: upload one sealed quote (no transfer or contract signature).','Origin: '+origin,'Arc testnet: 5042002','Round contract: '+ct,'Roster: A','Bidder: '+A,'Ciphertext SHA-256: '+h,'Nonce: '+nonce,'Expires (Unix seconds): '+expires].join('\n')});}
 if(f==='api/envelope'&&r.request().method()==='POST'){uploads++;if(unknown)return r.fulfill({status:503,body:'unknown'});return j({ok:true,blob,ciphertextSha256:h});}
 throw Error('Forbidden '+f);
});
const url=origin+'/portal.html#'+new URLSearchParams({contract:ct,scope,terms}),click=id=>p.locator('#'+id).click(),wait=id=>p.locator('#'+id).waitFor(),msg=text=>p.waitForFunction(t=>document.querySelector('#resumeStatus').textContent.includes(t),text);
const start=async()=>{await p.goto(url);await wait('content');await click('connect');await wait('offer')};const reload=async()=>{await p.reload();await wait('content');await click('connect');await wait('content')};const k='sg:upload:v1:'+ct+':A';
await start();await p.fill('#price','0.08');await click('prepare');await wait('register');assert.equal(uploads,1);
const original=await p.evaluate(k=>sessionStorage.getItem(k),k);for(const bad of ['0.08','ENCRYPTED_FIXTURE','0x'+'a'.repeat(130)])assert.equal(original.includes(bad),false);
await p.evaluate(()=>window.mode='cancel');await click('register');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('cancelled'));
await reload();await wait('register');assert.equal(await p.locator('#prepare').isDisabled(),true);assert.equal(await p.evaluate(()=>signs),0);
await p.evaluate(k=>sessionStorage.setItem(k,'corrupt'),k);await click('refresh');await msg('unreadable');assert.equal(await p.locator('#register').isVisible(),false);
await p.evaluate(({k,original})=>sessionStorage.setItem(k,original),{k,original});data.round++;await click('refresh');await msg('unreadable');assert.equal(await p.locator('#register').isVisible(),false);data.round--;
data.now=data.cutoff;await click('refresh');await msg('no longer available');assert.equal(await p.locator('#register').isVisible(),false);data.now=clock;
await click('refresh');await wait('register');await click('register');await msg('Do not resend');const args=await p.evaluate(()=>received);assert.deepEqual(args,{contract:ct,bidder:A,commitment:digest,ciphertextSha256:h,blobId:blob});assert.equal(sends,2);assert.equal(uploads,1);
await reload();await msg('Do not resend');assert.equal(await p.locator('#register').isVisible(),false);
data.entries.A={bidder:A,digest:w('a'),blob,ciphertextSha256:h,opened:'0'};await click('refresh');await msg('differs');
data.entries.A.digest=digest;await click('refresh');await msg('matches the registration');assert.equal(sends,2);assert.equal(uploads,1);
// Separate mocked attempt: ambiguous wallet error cannot be retried; an unacknowledged upload cannot be resubmitted.
data.entries.A=empty(A);await p.evaluate(({k,original})=>{sessionStorage.setItem(k,original);window.mode='unknown'},{k,original});await click('refresh');await wait('register');await click('register');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Lost wallet response'));await reload();await msg('Do not resend');assert.equal(sends,3);assert.equal(uploads,1);
await p.evaluate(k=>sessionStorage.removeItem(k),k);await click('refresh');unknown=true;await p.fill('#price','0.08');await click('prepare');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('503'));await reload();await msg('Do not retry');assert.equal(await p.locator('#prepare').isDisabled(),true);assert.equal(await p.locator('#register').isVisible(),false);assert.equal(uploads,2);
}finally{await browser.close();}
});
