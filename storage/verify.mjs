/** Public read-only verifier for the two actual published synthetic evidence envelopes.
 * No wallet dependencies are initialized, no private inputs accepted, no file writes or calls to signing/tx methods.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import {keccak_256} from '@noble/hashes/sha3.js';
import {SuiGrpcClient} from '@mysten/sui/grpc';
import {morseConfig,HttpAggregatorReadAdapter} from '@arcadiasystems/morse-sdk';
const require=createRequire(import.meta.url),t=require('tlock-js'),{decodeArmor}=require('tlock-js/age/armor'),{readAge}=require('tlock-js/age/age-reader-writer');
const args=process.argv.slice(2);assert.ok(args.length===0||(args.length===1&&args[0]==='--headers-only'),'usage: node verify.mjs [--headers-only]');
const decrypt=!args.includes('--headers-only'),arc='https://rpc.testnet.arc.io',contract='0x28e160b2fBa2eA1d5A55Ff1ab1c04eFfEA6F02C7',quick='52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
const run=promisify(execFile);
async function rpc(method,params){
  if(!['eth_chainId','eth_blockNumber','eth_getBlockByNumber','eth_call'].includes(method))throw new Error('read-only');
  let err;for(let i=0;i<3;i++){try{const {stdout}=await run('cast',['rpc','--rpc-url',arc,'--rpc-timeout','18','--raw',method,JSON.stringify(params)],{timeout:26000,maxBuffer:8e6});return JSON.parse(stdout);}catch(e){err=e;}}
  throw err;
}
const chain=Number(BigInt(await rpc('eth_chainId',[])));assert.equal(chain,5042002);
const block=await rpc('eth_blockNumber',[]);
const hash=b=>Buffer.from(keccak_256(b)).toString('hex');
async function call(sig,params=''){const d=await rpc('eth_call',[{to:contract,data:'0x'+hash(Buffer.from(sig)).slice(0,8)+params},block]);assert.ok(d&&d!=='0x','missing contract/record');return d.slice(2);}
const num=async sig=>Number(BigInt('0x'+await call(sig))),round=await num('beaconRound()'),opens=await num('openAt()'),cutoff=await num('cutoff()'),expiry=await num('expiry()'),scope='0x'+await call('scope()');
assert.equal(quick,t.defaultChainInfo.hash);assert.equal(round,34684132);assert.equal(opens,1692803367+3*(round-1));assert.ok(cutoff<opens&&opens<expiry);
const terms='Sealed Grant v2: same synthetic accessibility review, fixed scope v1; low eligible price wins, tie chooses roster A; advance only.';
assert.equal('0x'+hash(Buffer.from(terms,'utf8')),scope);
if(decrypt)assert.ok(Number(BigInt((await rpc('eth_getBlockByNumber',[block,false])).timestamp))>=opens,'future beacon: no opening attempted');
const cfg=morseConfig({network:'testnet'}),client=new SuiGrpcClient({network:'testnet',baseUrl:cfg.rpcUrl}),reader=HttpAggregatorReadAdapter.fromMorseConfig(cfg,client);
const word=x=>(typeof x==='number'||typeof x==='bigint'?x.toString(16):x.replace(/^0x/,'')).padStart(64,'0');
function bidHash(b){return '0x'+hash(Buffer.from([hash(Buffer.from('SealedGrantBids.v2')),b.chainId,b.contract,b.scope,b.round,b.bidder,b.payee,BigInt(b.amount),b.salt].map(word).join(''),'hex'));}
const ids=new Set();for(const [i,roster] of ['A()','B()'].entries()){
  const bidder='0x'+(await call(roster)).slice(-40);const entry=await call('entries(address)',word(bidder));assert.equal(entry.length,256);const [commit,blob,sha]=entry.match(/.{64}/g);assert.notEqual(blob,'0'.repeat(64));
  const id=Buffer.from(blob,'hex').toString('base64url');assert.ok(!ids.has(id));ids.add(id);
  const bytes=Buffer.from(await reader.readBlob(id,{signal:AbortSignal.timeout(40000)}));assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
  const {header}=readAge(decodeArmor(bytes.toString('ascii')));assert.equal(header.recipients.length,1);const [recipient]=header.recipients;assert.equal(recipient.type,'tlock');assert.deepEqual(recipient.args,[String(round),quick]);
  let result={bidder,walrusBlobId:id,chainRound:round,bytes:bytes.length,sha256:sha,commitment:'0x'+commit};
  if(decrypt){
    const b=JSON.parse((await t.timelockDecrypt(bytes.toString('ascii'),t.mainnetClient())).toString());
    assert.equal(b.v,2);assert.equal(b.chainId,chain);assert.equal(b.contract.toLowerCase(),contract.toLowerCase());assert.equal(b.scope.toLowerCase(),scope.toLowerCase());assert.equal(b.round,round);
    assert.equal(b.bidder.toLowerCase(),bidder);assert.equal(b.payee.toLowerCase(),bidder);assert.match(b.salt,/^0x[0-9a-fA-F]{64}$/);assert.equal(String(b.amount),i?'100000':'80000');assert.equal(bidHash(b),'0x'+commit);
    result.openedMicroUSDC=String(b.amount);
  }console.log(JSON.stringify(result));
}console.log(decrypt?'PASS: public Arc roster → real Morse/Walrus ciphertext → checked Quicknet header → beacon decryption → exact two bidder commitments. No signer used.':'PASS: verified two public ciphertexts and Quicknet release headers only. Decryption NOT attempted.');
