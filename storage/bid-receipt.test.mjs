import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {inspectEntry,supportedRuntime} from './bid-receipt.mjs';
const R=new URL('../proof/evidence/',import.meta.url);
const m=JSON.parse(readFileSync(new URL('manifest.json',R)));
const hexd=b=>createHash('sha256').update(b).digest('hex');
const b=m.bids.A;
const bytes=readFileSync(new URL('A.age',R));
const word='0'.repeat(64);
const entry=(d=b.ciphertextSha256.slice(2))=>'0x'+b.commitment.slice(2)+Buffer.from(b.blobId,'base64url').toString('hex')+d+word;
const check=(r,get,e=entry())=>inspectEntry({round:r,entry:e},get);
test('real published envelope matches registered digest and exclusive release header, without opening',async()=>{
 let id;const s=await check(m.beaconRound,x=>{id=x;return bytes;});assert.equal(id,b.blobId);assert.equal(s.status,'CIPHERTEXT_AND_HEADER_MATCH');assert.equal(s.openedAtBlock,false);assert.equal(s.bytes,1064);assert.equal(s.amount,undefined);
});
test('unavailable means a failed read now, not invalid bid',async()=>{assert.equal((await check(m.beaconRound,()=>{throw Error('timeout')})).status,'STORAGE_READ_UNAVAILABLE');});
test('bytes that do not match stay distinct from unavailable storage',async()=>{assert.equal((await check(m.beaconRound,()=>Buffer.from('unrelated bytes'))).status,'CIPHERTEXT_DIGEST_MISMATCH');});
test('matching digest is not a valid tlock envelope',async()=>{const junk=Buffer.from('not AGE');assert.equal((await check(m.beaconRound,()=>junk,entry(hexd(junk)))).status,'INVALID_TIMELOCK_ENVELOPE');});
test('actual different release round fails despite matching digest',async()=>{assert.equal((await check(m.beaconRound+1,()=>bytes)).status,'UNEXPECTED_TIMELOCK_HEADER');});
test('never tries lookup for an unregistered slot',async()=>{let called=false;assert.equal((await check(m.beaconRound,()=>{called=true;},'0x'+word.repeat(4))).status,'NOT_REGISTERED_AT_BLOCK');assert.equal(called,false);});
test('runtime pinned to published template; rejects changed logic or inconsistent embedded immutable',()=>{
 const t=JSON.parse(readFileSync(new URL('runtime-template.json',R)));assert.equal(supportedRuntime(t.object),true);
 const changed=Buffer.from(t.object.slice(2),'hex');changed[0]^=1;assert.equal(supportedRuntime('0x'+changed.toString('hex')),false);
 const torn=Buffer.from(t.object.slice(2),'hex');const [p]=Object.values(t.immutableReferences)[0];torn[p.start]^=1;assert.equal(supportedRuntime('0x'+torn.toString('hex')),false);
});
