'use strict';
// Browser-level test: all routes are intercepted; no real network, wallet or signature.
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const root=path.join(__dirname,'..'),origin='https://desk.test',a=n=>'0x'+n.repeat(40),w=n=>'0x'+n.repeat(64),A=a('a'),B=a('b'),scope=w('1'),now=1800000000,amount='80000';
const invites=[a('c'),a('d'),a('e')],terms=['First brief','Second brief','Third brief'];
const hash=i=>new URLSearchParams({contract:invites[i],scope,terms:terms[i]}).toString();
const state=i=>({ok:true,chainId:5042002,contract:invites[i],scope,sponsor:a('9'),A,B,token:a('6'),budget:'100000',block:1100+i,blockHash:w('f'),storageUpload:false,done:true,funded:true,now,cutoff:now-300,opens:now-200,expiry:now-100,round:1,
 entries:Object.fromEntries([['A',A],['B',B]].map(([k,bidder])=>[k,{bidder,digest:w('3'),blob:w('4'),ciphertextSha256:w('5'),opened:amount}]))});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
test('same-tab invitations change automatically without stale renders, signatures or false claims of opening',async()=>{
 const br=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true});
 try{
  const p=await br.newPage();const calls=[],h=[];let holdWallet=false;const walletStart=deferred(),walletRelease=deferred();
  await p.exposeFunction('walletCall',async x=>{calls.push(x);if(holdWallet&&x==='eth_requestAccounts'){walletStart.resolve();await walletRelease.promise;}});await p.addInitScript(({scope,A,terms})=>{window.SealedGrantCore={hashScope:t=>terms.includes(t)?scope:''};window.ethereum={request:async({method})=>{await window.walletCall(method);return method==='eth_chainId'?'0x4cef52':[A]}}},{scope,A,terms});
  let heldRound=false,heldReceipt=false,opened=true;const slow=deferred(),slowReceipt=deferred(),waiting=deferred(),waitingReceipt=deferred();
  await p.route('**/*',async r=>{
   const u=new URL(r.request().url());assert.equal(u.origin,origin);
   const f=u.pathname.slice(1);if(['portal.html','portal.js','portal.css','settlement.js','logo.svg','favicon.svg'].includes(f))return r.fulfill({path:path.join(root,f)});if(f==='portal-core.js')return r.fulfill({contentType:'application/javascript',body:'/* fixture */'});
   const i=invites.indexOf(u.searchParams.get('contract'));assert.notEqual(i,-1);
   if(f==='api/round'){h.push(i);if(i===1&&heldRound){waiting.resolve();await slow.promise;}return r.fulfill({json:state(i)}).catch(()=>{});}
   if(f==='api/receipt'){const result={contract:invites[i],slot:'A',block:501,chainId:5042002,decryptionAttempted:false,openedAtBlock:opened,status:'CIPHERTEXT_AND_HEADER_MATCH'};if(heldReceipt){waitingReceipt.resolve();await slowReceipt.promise;}return r.fulfill({json:result}).catch(()=>{});}
   throw Error('Forbidden HTTP request: '+f);
  });
  const expectTerms=i=>p.waitForFunction(x=>!document.querySelector('#content').hidden&&document.querySelector('#terms').textContent===x,terms[i]);
  const read=()=>p.getByRole('button',{name:'Check receipt A'}).click();
  const status=text=>p.waitForFunction(x=>document.querySelector('#receiptStatus').textContent.includes(x),text);
  await p.goto(origin+'/portal.html#'+hash(0));await expectTerms(0);await read();await status('had already been opened onchain');
  assert.match(await p.locator('#receiptStatus').textContent(),/header targets the scheduled opening round.*Arc block 501.*did not decrypt/i);
  // Row on the newer UI snapshot says OPENED. Earlier receipt block must not inherit that status.
  opened=false;await read();await status('had not been opened onchain');
  opened=undefined;await read();await status('Opening status was not verified');opened=true;
  heldReceipt=true;await read();await waitingReceipt.promise;
  heldRound=true;await p.evaluate(x=>location.hash=x,hash(1));await waiting.promise;
  await p.evaluate(x=>location.hash=x,hash(2));await expectTerms(2);
  slow.resolve();slowReceipt.resolve();await p.waitForLoadState('networkidle');
  assert.equal(await p.locator('#terms').innerText(),terms[2]);assert.equal(await p.locator('#receiptStatus').innerText(),'');
  assert.ok(h.includes(1)&&h.includes(2));assert.deepEqual(calls,[]);
  await p.evaluate(()=>history.back());await expectTerms(1);assert.deepEqual(calls,[]);
  // An already-requested connection to the old invitation may still be open in the wallet;
  // the new desk must neither inherit it nor issue additional wallet prompts.
  holdWallet=true;await p.locator('#connect').click();await walletStart.promise;
  await p.evaluate(x=>location.hash=x,hash(0));await expectTerms(0);walletRelease.resolve();await p.waitForLoadState('networkidle');
  assert.equal(await p.locator('#identity').textContent(),'Not connected');assert.deepEqual(calls,['eth_requestAccounts']);
 }finally{await br.close()}
});
