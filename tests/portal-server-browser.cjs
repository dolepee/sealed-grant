'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const root = path.resolve(__dirname, '..');
const manifest = require('../proof/evidence/manifest.json');
(async () => {
  const { server } = await import('../portal-server/server.mjs');
  const contract = manifest.positiveContract.toLowerCase();
  const entries = Object.fromEntries(['A','B'].map(slot => {
    const b = manifest.bids[slot];
    return [slot, {
      bidder:b.bidder.toLowerCase(), digest:b.commitment,
      blob:'0x'+Buffer.from(b.blobId,'base64url').toString('hex'),
      ciphertextSha256:b.ciphertextSha256, opened:slot==='A'?'80000':'100000'
    }];
  }));
  const fixture = {
    ok:true,chainId:5042002,contract,token:manifest.token.toLowerCase(),
    sponsor:manifest.sponsor.toLowerCase(),A:entries.A.bidder,B:entries.B.bidder,
    scope:manifest.scope,budget:'100000',funded:true,done:true,cutoff:manifest.cutoff,
    opens:manifest.opens,expiry:manifest.expiry,round:manifest.beaconRound,now:manifest.expiry+1,
    block:76496582,blockHash:'0x'+ 'a'.repeat(64),phase:'FINALIZED',entries
  };
  const s = server({
    getRound: async target => { assert.equal(target,contract); return fixture; },
    getBlob: async id => {
      const slot=['A','B'].find(k=>manifest.bids[k].blobId===id);
      if(!slot) throw Error('fixture not found');
      return fs.readFileSync(path.join(root,'proof','evidence',slot+'.age'));
    }
  });
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+s.address().port;
  const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM});
  try {
    const cx=await b.newContext({viewport:{width:390,height:860}});
    await cx.addCookies([{name:'testPreviewSession',value:'fixture-auth',url:origin}]);
    const p=await cx.newPage();
    const requests=[], previewCredentials=[];
    await p.route('**/*',async route => {
      const url=new URL(route.request().url());
      if(url.origin!==origin){requests.push(url.origin);return route.abort();}
      if(url.pathname.startsWith('/api/')) previewCredentials.push((await route.request().allHeaders()).cookie||'');
      return route.continue();
    });
    // The bundled ciphertext belongs to the historical round, not the current homepage feature.
    await p.goto(origin+'/portal.html#'+new URLSearchParams({contract,scope:manifest.scope,terms:manifest.bidScope}));
    await p.waitForFunction(()=>document.getElementById('stage').textContent.includes('Finalized'));
    assert.equal(await p.locator('#terms').textContent(),manifest.bidScope);
    assert(!await p.locator('#offer').isVisible());
    assert.equal(await p.locator('#actions button').count(),0);
    await p.getByRole('button',{name:'Check receipt A'}).click();
    await p.waitForFunction(()=>document.getElementById('receiptResult').textContent.includes('CIPHERTEXT_AND_HEADER_MATCH'));
    assert.match(await p.locator('#receiptStatus').textContent(),/matches its Arc registration/);
    assert.equal(await p.locator('#receiptDetails').getAttribute('open'),null);
    const receipt=await p.request.get(origin+'/api/receipt?contract='+contract+'&slot=A');
    assert.equal(receipt.status(),200);
    const proof=await receipt.json();
    assert.equal(proof.status,'CIPHERTEXT_AND_HEADER_MATCH');
    assert.equal(proof.decryptionAttempted,false);
    const denied=await p.request.post(origin+'/api/envelope?contract='+contract+'&slot=A',{data:'not sealed'});
    assert.equal(denied.status(),403);
    const crafted=new URL(p.url());const u=new URLSearchParams(crafted.hash.slice(1));
    u.set('terms',u.get('terms')+'x');crafted.hash=u.toString();
    await p.goto(crafted.href);
    await p.waitForFunction(()=>document.getElementById('content').hidden && !document.getElementById('status').textContent.includes('Reading'));
    assert.deepEqual(requests,[]);
    assert(previewCredentials.length>=1&&previewCredentials.every(c=>c.includes('testPreviewSession=fixture-auth')),'same-origin preview requests must retain the access session');
    console.log('Integrated 390px browser / real HTTP server / bundled Keccak / recorded Morse ciphertext PASS. Fixture state only, no signatures or outbound network.');
  } finally { await b.close(); await new Promise(r=>s.close(r)); }
})().catch(e=>{console.error(e);process.exitCode=1});
