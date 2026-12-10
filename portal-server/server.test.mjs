import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {once} from 'node:events';
import {keccak_256} from '@noble/hashes/sha3.js';import {secp256k1} from '@noble/curves/secp256k1.js';
import {server} from './server.mjs';import {roundView,TOKEN,ZERO,receipt,calculatePhase} from './arc.mjs';import {UploadGate,hashBytes,configuredGate} from './upload.mjs';
const data=async f=>JSON.parse(await readFile(new URL('../proof/evidence/'+f,import.meta.url)));
const m=await data('manifest.json'),template=await data('runtime-template.json'),cipher=await readFile(new URL('../proof/evidence/A.age',import.meta.url));
const word=v=>BigInt(v).toString(16).padStart(64,'0'),hex=v=>'0x'+word(v),selector=s=>Buffer.from(keccak_256(Buffer.from(s))).toString('hex').slice(0,8);
const wallet=m.bids.A.bidder.toLowerCase(),contract=m.positiveContract.toLowerCase(),now=m.cutoff-1000;
const A={bidder:wallet,digest:m.bids.A.commitment,blob:'0x'+Buffer.from(m.bids.A.blobId,'base64url').toString('hex'),ciphertextSha256:hashBytes(cipher),opened:'0'};
const wordRow=k=>'0x'+[k.digest,k.blob,k.ciphertextSha256,k.opened].map(x=>word(x)).join('');
const B={bidder:m.bids.B.bidder.toLowerCase(),digest:ZERO,blob:ZERO,ciphertextSha256:ZERO,opened:'0'};
const fixture={ok:true,chainId:5042002,contract,A:wallet,B:B.bidder,scope:m.scope,round:m.beaconRound,cutoff:m.cutoff,opens:m.opens,expiry:m.expiry,budget:'100000',funded:true,done:false,phase:'REGISTRATION',now,block:100,blockHash:hex(9),token:TOKEN,entries:{A,B}};
function arcFixture(opts={}){
 const sigs={token:TOKEN,sponsor:m.sponsor,A:wallet,B:B.bidder,scope:m.scope,budget:100000,cutoff:m.cutoff,openAt:m.opens,expiry:m.expiry,beaconRound:m.beaconRound,funded:1,done:0,decimals:6,...opts.fields};
 const map=Object.fromEntries(Object.entries(sigs).map(([k,v])=>[selector(k+'()'),v]));let reads=0;
 return async(method,p)=>{if(method==='eth_chainId')return opts.chain||'0x4cef92';if(method==='eth_getBlockByNumber'){reads++;return {number:'0x64',timestamp:hex(now),hash:hex(opts.reorg&&reads===2?10:9)};}if(method==='eth_getCode')return opts.code??template.object;
 assert.equal(p[1],'0x64');const input=p[0].data.slice(2);const s=input.slice(0,8);if(s===selector('entries(address)'))return wordRow(input.endsWith(wallet.slice(2))?A:B);if(s===selector('balanceOf(address)'))return hex(opts.balance??100000);assert.ok(s in map);return hex(map[s]);};
}
test('confirmed reads are at one canonical block, six decimals, funded and both entries',async()=>{const p=await roundView(contract,arcFixture({chain:hex(5042002)}));assert.equal(p.A,wallet);assert.equal(p.escrowBalance,'100000');assert.equal(p.entries.A.blob,A.blob);assert.equal(p.entries.B.digest,ZERO);assert.equal(p.phase,'REGISTRATION');});
test('wrong chain/code/token/balance/clock or changed block fails closed',async()=>{for(const x of [{chain:'0x1'},{code:'0x00'},{fields:{token:'0x01'}},{balance:99999},{fields:{openAt:900}},{reorg:true}])await assert.rejects(roundView(contract,arcFixture({chain:hex(5042002),...x})));});
test('boundaries distinguish supported outcomes',()=>{assert.equal(calculatePhase({...fixture,now:m.cutoff}),'LOCKED');assert.equal(calculatePhase({...fixture,now:m.opens}),'OPENING');assert.equal(calculatePhase({...fixture,now:m.expiry}),'REFUND_READY');assert.equal(calculatePhase({...fixture,done:true}),'FINALIZED');});
async function start(options){const s=server(options);s.listen(0,'127.0.0.1');await once(s,'listening');const url='http://127.0.0.1:'+s.address().port;return {s,url,close:()=>new Promise(r=>s.close(r))};}
test('HTTP public routes return only checked and registered bytes; default never enables upload',async()=>{
 const q=await start({getRound:async()=>fixture,getBlob:async()=>cipher});try{
  const path=(route,slot='')=>q.url+'/api/'+route+'?contract='+contract+slot;
  const r=await fetch(path('round'));assert.equal((await r.json()).storageUpload,false);
  const a=await fetch(path('receipt','&slot=A'));assert.equal((await a.json()).status,'CIPHERTEXT_AND_HEADER_MATCH');
  const c=await fetch(path('envelope','&slot=A'));assert.ok(Buffer.from(await c.arrayBuffer()).equals(cipher));
  const un=await fetch(path('envelope','&slot=B'));assert.equal(un.status,404);
  assert.equal((await fetch(path('envelope','&slot=A'),{method:'POST',body:'plaintext'})).status,403);
  assert.equal((await fetch(path('upload-challenge','&slot=A&sha256='+A.ciphertextSha256))).status,403);
  assert.equal((await fetch(path('round','&keys=oops'))).status,400);
  assert.equal((await fetch(q.url+'/.git/config')).status,404);
  assert.equal((await fetch(q.url+'/portal-server/server.mjs')).status,404);
  assert.equal((await fetch(q.url+'/')).status,200);
 }finally{await q.close();}
});
test('wrong/offline storage never returns bytes',async()=>{for(const reader of [async()=>Buffer.from('wrong'),async()=>{throw Error('offline')}])assert.equal((await receipt(fixture,'A',reader)).bytes,null);});
const secret=Buffer.from('1'.padStart(64,'0'),'hex'); // standard public test vector, no actual signer/funds
const signer='0x'+Buffer.from(keccak_256(secp256k1.getPublicKey(secret,false).slice(1))).subarray(-20).toString('hex');
function signature(msg){const b=Buffer.from(msg),d=keccak_256(Buffer.concat([Buffer.from('\x19Ethereum Signed Message:\n'+b.length),b]));const sig=secp256k1.Signature.fromBytes(secp256k1.sign(d,secret,{prehash:false,format:'recovered'}),'recovered');return '0x'+Buffer.from(sig.toBytes('compact')).toString('hex')+(27+sig.recovery).toString(16);}
const blank={...fixture,A:signer,entries:{A:{...B,bidder:signer},B}};
function gateFixture(){let spent=false;let calls=0;const gate=new UploadGate({contract,audience:'https://example.org',clock:()=>now,mark:async()=>{if(spent)throw Error('ALREADY_ATTEMPTED');spent=true;},upload:async()=>{calls++;return m.bids.A.blobId;}});return {gate,count:()=>calls};}
test('authorized mock write uses wallet-bound digest; wrong signer, bytes and replay cannot make another attempt',async()=>{const {gate,count}=gateFixture(),ch=gate.challenge(blank,'A',hashBytes(cipher)),sig=signature(ch.message);
 await assert.rejects(gate.put(blank,'A',ch.nonce,signature(ch.message+'wrong'),cipher),/INVALID_SIGNATURE/);
 await assert.rejects(gate.put(blank,'A',ch.nonce,sig,Buffer.from('changed')),/UPLOAD_DIGEST_MISMATCH/);
 const r=await gate.put(blank,'A',ch.nonce,sig,cipher);assert.equal(r.registered,false);assert.equal(r.walrusBlobId,m.bids.A.blobId);
 await assert.rejects(gate.put(blank,'A',ch.nonce,sig,cipher),/NONCE/);
 const again=gate.challenge(blank,'A',hashBytes(cipher));await assert.rejects(gate.put(blank,'A',again.nonce,signature(again.message),cipher),/ALREADY_ATTEMPTED/);assert.equal(count(),1);
});
test('mock gate refuses plaintext, closed or populated slots, out-of-round and expired nonce',async()=>{const {gate,count}=gateFixture();assert.equal(await configuredGate({}),null);
 const bytes=Buffer.from('my quote is twenty');const ch=gate.challenge(blank,'A',hashBytes(bytes));await assert.rejects(gate.put(blank,'A',ch.nonce,signature(ch.message),bytes),/NOT_SEALED/);
 assert.throws(()=>gate.challenge(fixture,'A',hashBytes(bytes)));assert.throws(()=>gate.challenge({...blank,phase:'OPENING'},'A',hashBytes(bytes)));
 assert.throws(()=>gate.challenge({...blank,contract:wallet},'A',hashBytes(bytes)));gate.clock=()=>now+150;
 await assert.rejects(gate.put(blank,'A',ch.nonce,signature(ch.message),bytes),/EXPIRED/);assert.equal(count(),0);
});
test('upload challenge and raw POST work via HTTP when explicitly enabled with mock storage, source not exposed',async()=>{
 const {gate,count}=gateFixture();const q=await start({gate,getRound:async()=>blank,getBlob:async()=>cipher,publicOrigin:'https://example.org'});try{
 const endpoint=q.url+'/api/',args='?contract='+contract+'&slot=A',origin='https://example.org';
 assert.equal((await fetch(endpoint+'upload-challenge'+args+'&sha256='+A.ciphertextSha256,{headers:{origin:'https://wrong.org'}})).status,403);
 const ch=await (await fetch(endpoint+'upload-challenge'+args+'&sha256='+A.ciphertextSha256,{headers:{origin}})).json();assert.equal(ch.ok,true);
 const response=await fetch(endpoint+'envelope'+args,{method:'POST',headers:{origin,'Content-Type':'application/octet-stream','X-Upload-Nonce':ch.nonce,'X-Upload-Signature':signature(ch.message)},body:cipher});
 assert.equal(response.status,201);assert.equal((await response.json()).blob,A.blob);assert.equal(count(),1);
 }finally{await q.close();}
});
