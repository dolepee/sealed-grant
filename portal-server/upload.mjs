import {randomBytes,createHash} from 'node:crypto';
import {open,stat,readFile} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {secp256k1} from '@noble/curves/secp256k1.js';
import {keccak_256} from '@noble/hashes/sha3.js';
import {inspectEntry} from '../storage/bid-receipt.mjs';
import {requireOk,address,ZERO} from './arc.mjs';
export const hashBytes=x=>'0x'+createHash('sha256').update(x).digest('hex');
export function recover(message,signature){
 requireOk(/^0x[0-9a-f]{130}$/i.test(signature),'INVALID_SIGNATURE');
 const raw=Buffer.from(signature.slice(2),'hex'),v=raw[64];requireOk(v===27||v===28||v===0||v===1,'INVALID_SIGNATURE');
 const s=secp256k1.Signature.fromBytes(raw.subarray(0,64),'compact');
 requireOk(!s.hasHighS(),'INVALID_SIGNATURE');
 const text=Buffer.from(message);
 const digest=keccak_256(Buffer.concat([Buffer.from('\x19Ethereum Signed Message:\n'+text.length),text]));
 const point=s.addRecoveryBit(v>=27?v-27:v).recoverPublicKey(digest);
 return '0x'+Buffer.from(keccak_256(point.toBytes(false).subarray(1))).subarray(-20).toString('hex');
}
export class UploadGate{
 constructor({contract,audience,mark,upload,clock=()=>Date.now()/1000}){
  requireOk(address(contract)&&typeof audience==='string'&&/^https?:\/\/[^\s/]+$/.test(audience),'INVALID_GATE');
  this.contract=contract.toLowerCase();this.audience=audience;this.mark=mark;this.upload=upload;this.clock=clock;this.nonces=new Map();
 }
 available(p){return this.contract===p.contract&&p.funded&&!p.done&&p.phase==='REGISTRATION'&&p.cutoff-Math.max(p.now,this.clock())>=60;}
 info(p){return {enabled:this.available(p),mode:'MORSE_TESTNET',requiresWalletSignature:true,origin:this.audience};}
 check(p,slot,sha256){
  requireOk(this.available(p),'UPLOAD_NOT_AVAILABLE');
  requireOk(/^0x[0-9a-f]{64}$/.test(sha256)&&p.entries[slot]?.digest===ZERO,'CANNOT_UPLOAD_FOR_SLOT');
 }
 challenge(p,slot,sha256){
  this.check(p,slot,sha256);const now=Math.floor(this.clock());
  for(const [id,c] of this.nonces){if(c.expires<=now)this.nonces.delete(id);}
  requireOk(this.nonces.size<200,'UPLOAD_BUSY');
  const nonce=randomBytes(24).toString('hex'),expires=Math.min(now+120,p.cutoff-30),bidder=p[slot];
  const message=['Sealed Grant: upload one sealed quote (no transfer or contract signature).','Origin: '+this.audience,'Arc testnet: 5042002','Round contract: '+p.contract,'Roster: '+slot,'Bidder: '+bidder,'Ciphertext SHA-256: '+sha256,'Nonce: '+nonce,'Expires (Unix seconds): '+expires].join('\n');
  this.nonces.set(nonce,{expires,slot,sha256,bidder,message,contract:p.contract});
  return {ok:true,nonce,message,expires};
 }
 async put(p,slot,nonce,signature,bytes){
  const c=this.nonces.get(nonce);requireOk(c&&c.slot===slot&&c.contract===p.contract&&c.expires>this.clock(),'INVALID_OR_EXPIRED_NONCE');
  this.check(p,slot,c.sha256);requireOk(c.bidder===p[slot]&&hashBytes(bytes)===c.sha256,'UPLOAD_DIGEST_MISMATCH');
  let signer;try{signer=recover(c.message,signature);}catch{throw Error('INVALID_SIGNATURE');}requireOk(signer===p[slot].toLowerCase(),'INVALID_SIGNATURE');
  requireOk(bytes.length>0&&bytes.length<=32768,'UPLOAD_SIZE');
  requireOk(/^[\x09\x0a\x0d\x20-\x7e]+$/.test(bytes.toString('latin1'))&&bytes.toString('ascii').startsWith('-----BEGIN AGE ENCRYPTED FILE-----'),'NOT_SEALED_CIPHERTEXT');
  const entry='0x'+'1'.repeat(64)+'2'.repeat(64)+c.sha256.slice(2)+'0'.repeat(64);
  const checked=await inspectEntry({entry,round:p.round},()=>bytes);requireOk(checked.status==='CIPHERTEXT_AND_HEADER_MATCH','WRONG_TIMELOCK_ENVELOPE');
  requireOk(this.nonces.delete(nonce),'NONCE_ALREADY_USED');await this.mark(p.contract,slot,c.sha256); // durable, exclusive, before first signed SDK operation
  const id=await this.upload(bytes,p.contract,slot);requireOk(/^[A-Za-z0-9_-]{43}$/.test(id)&&Buffer.from(id,'base64url').toString('base64url')===id,'INVALID_MORSE_RESULT');
  return {ok:true,walrusBlobId:id,blob:'0x'+Buffer.from(id,'base64url').toString('hex'),ciphertextSha256:c.sha256,registered:false};
 }
}
export async function configuredGate(env){
 if(env.SG_ENABLE_MORSE_UPLOAD!=='YES_TESTNET_ONE_PER_SLOT')return null;
 const dir=env.SG_UPLOAD_LEDGER, keyfile=env.SG_TESTNET_SUI_KEY_FILE, wallet=env.SG_TESTNET_SUI_ADDRESS;
 requireOk(dir&&keyfile&&isAbsolute(dir)&&isAbsolute(keyfile)&&/^0x[0-9a-f]{64}$/.test(wallet),'MISSING_UPLOAD_CONFIGURATION');
 const ds=await stat(dir);requireOk(ds.isDirectory()&&!(ds.mode&0o077),'LEDGER_MUST_BE_PRIVATE');
 const ks0=await stat(keyfile);requireOk(ks0.isFile()&&ks0.size>0&&ks0.size<1000&&!(ks0.mode&0o077),'INVALID_PAYER_FILE');
 return new UploadGate({contract:env.SG_UPLOAD_ROUND,audience:env.SG_PUBLIC_ORIGIN,mark:async(contract,slot,digest)=>{
   let f;try{f=await open(join(dir,contract+'.'+slot+'.started'),'wx',0o600);}catch(e){if(e.code==='EEXIST')throw Error('ALREADY_ATTEMPTED');throw e;}
   try{await f.writeFile(JSON.stringify({digest,when:new Date().toISOString()}));await f.sync();}finally{await f.close();}
 },upload:async(bytes,contract,slot)=>{
   // Dedicated Sui testnet payer configured OUTSIDE the HTTP request; never an Arc key.
   const ks=await stat(keyfile);requireOk(ks.isFile()&&ks.size<1000&&!(ks.mode&0o077),'INVALID_PAYER_FILE');
   const {Ed25519Keypair}=await import('@mysten/sui/keypairs/ed25519');
   const {SuiGrpcClient}=await import('@mysten/sui/grpc');
   const {KeypairAdapter,DefaultWalrusWriteAdapter,morseConfig,uploadRecipientFileFromBytes}=await import('@arcadiasystems/morse-sdk');
   const material=(await readFile(keyfile,'utf8')).trim();
   let input=material;
   if(material.startsWith('[')){
     const list=JSON.parse(material);
     requireOk(Array.isArray(list)&&list.length===1&&typeof list[0]==='string','INVALID_TESTNET_KEYSTORE');
     const raw=Buffer.from(list[0],'base64');
     requireOk(raw.length===33&&raw[0]===0&&raw.toString('base64')===list[0],'INVALID_TESTNET_KEYSTORE');
     input=raw.subarray(1);
   }
   const k=Ed25519Keypair.fromSecretKey(input);requireOk(k.toSuiAddress()===wallet,'PAYER_ADDRESS_MISMATCH');
   const cfg=morseConfig({network:'testnet'}),sui=new SuiGrpcClient({network:'testnet',baseUrl:cfg.rpcUrl});
   const w=DefaultWalrusWriteAdapter.fromConfig({network:'testnet',suiClient:sui,uploadRelay:{host:'https://upload-relay.testnet.walrus.space',sendTip:{max:500}}},k);
   const q=await w.client.storageCost(bytes.length,2);requireOk(q.totalCost<=5000000n,'STORAGE_QUOTE_TOO_HIGH');
   const result=await uploadRecipientFileFromBytes(new KeypairAdapter(k,sui),cfg,{walrus:w,bytes,recipients:[wallet],name:'sealed-'+contract+'-'+slot,contentType:'application/octet-stream',upload:{epochs:2,deletable:true}});
   return result.blobId;
 }});
}
