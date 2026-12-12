import http from 'node:http';
import {readFile} from 'node:fs/promises';
const STATIC = new Set(('index.html purchase.png logo.svg favicon.svg portal-core/portal-core.js review.html review.css review.js rescue.js independent.js payout-check.js share.html round.html portal.html practice.html style.css round.css portal.css settlement.js portal.js portal-core.js share.js release-data.js desk.js round.js ui.js policy.js THIRD-PARTY-NOTICES.txt public-proof.zip sponsor-kit.zip supplier-kit.zip storage-verifier.zip storage/BID-RECEIPT.md').split(' '));
const MIME={png:'image/png',svg:'image/svg+xml',html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',zip:'application/zip',md:'text/plain; charset=utf-8',txt:'text/plain; charset=utf-8'};
import {pathToFileURL} from 'node:url';
import {address,makeMorseReader,roundView,receipt,requireOk} from './arc.mjs';
import {configuredGate} from './upload.mjs';
const json=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj));};
function code(err){return {INVALID_SIGNATURE:403,UPLOAD_NOT_AVAILABLE:403,CANNOT_UPLOAD_FOR_SLOT:409,ALREADY_ATTEMPTED:409,NONCE_ALREADY_USED:409,INVALID_OR_EXPIRED_NONCE:409,UPLOAD_DIGEST_MISMATCH:422,UPLOAD_SIZE:413,NOT_SEALED_CIPHERTEXT:422,WRONG_TIMELOCK_ENVELOPE:422,UNSUPPORTED_ROUND:422,INVALID_ROUND:422,INVALID_ESCROW:422,UPLOAD_BUSY:429,INCONSISTENT_QUICKNET_SCHEDULE:422}[err]||502;}
export function server({getRound=roundView,getBlob=makeMorseReader(),gate=null,limit=150,maxActive=12,publicOrigin=null}={}){
 if(publicOrigin)requireOk(new URL(publicOrigin).origin===publicOrigin&&(new URL(publicOrigin).protocol==='https:'||['localhost','127.0.0.1'].includes(new URL(publicOrigin).hostname)),'INVALID_PUBLIC_ORIGIN');
 let count=0,minute=0,active=0;
 const snapshotCache=new Map(), snapshotTTL=20_000, maxSnapshots=64;
 const s=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  const host=req.headers.host??'';
  const localHosts=['127.0.0.1:'+s.address()?.port,'localhost:'+s.address()?.port];
  const declared=publicOrigin||gate?.audience;
  if(!localHosts.includes(host)&&(!declared||new URL(declared).host!==host))return json(res,403,{ok:false,error:'UNTRUSTED_HOST'});
  const current=Math.floor(Date.now()/60000);if(current!==minute){minute=current;count=0;}
  if(++count>limit||active>=maxActive)return json(res,429,{ok:false,error:'BUSY_RETRY'});
  let u;try{u=new URL(req.url,'http://local');}catch{return json(res,400,{ok:false,error:'INVALID_URL'});}
  const path=u.pathname,write=req.method==='POST'&&path==='/api/envelope',challenge=path==='/api/upload-challenge';
  if(req.method==='GET'&&(path==='/'||STATIC.has(path.slice(1)))){
   const name=path==='/'?'index.html':path.slice(1);
   const type=MIME[name.split('.').pop()];
   if(u.search||req.url.includes('..')||req.url.includes('%')||req.url.startsWith('//'))return json(res,400,{ok:false,error:'INVALID_ASSET'});
   try{const mapped=['portal-core.js','THIRD-PARTY-NOTICES.txt'].includes(name)?'portal-core/'+name:name;const data=await readFile(new URL('../'+mapped,import.meta.url));
    const connect=name==='review.html'?"'self' https://api.drand.sh https://rpc.testnet.arc.io https://arc-testnet.drpc.org https://aggregator.walrus-testnet.walrus.space":name==='portal.html'?"'self' https://api.drand.sh":"'self'";
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src "+connect+"; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'");
    res.writeHead(200,{'Content-Type':type});return res.end(data);
   }catch{return json(res,404,{ok:false,error:'NOT_FOUND'});}
  }
  if(!['/api/round','/api/receipt','/api/envelope','/api/upload-challenge'].includes(path))return json(res,404,{ok:false,error:'NOT_FOUND'});
  if(req.method!=='GET'&&!write)return json(res,405,{ok:false,error:'METHOD_NOT_ALLOWED'});
  if((write||challenge)&&!gate)return json(res,403,{ok:false,error:'UPLOAD_DISABLED'});
  if((write||challenge)&&!(req.headers.origin===gate.audience||(!write&&!req.headers.origin&&req.headers['sec-fetch-site']==='same-origin'&&host===new URL(gate.audience).host)))return json(res,403,{ok:false,error:'ORIGIN_MISMATCH'});
  const allowed=path==='/api/round'?['contract']:challenge?['contract','slot','sha256']:['contract','slot'];
  const {searchParams:q}=u;
  if([...q.keys()].some(k=>!allowed.includes(k))||allowed.some(k=>q.getAll(k).length!==1)||!address(q.get('contract'))||
     (allowed.includes('slot')&&!['A','B'].includes(q.get('slot')))||(challenge&&!/^0x[0-9a-f]{64}$/.test(q.get('sha256'))))return json(res,400,{ok:false,error:'INVALID_PARAMETERS'});
  const contract=q.get('contract').toLowerCase(),slot=q.get('slot');
  if(write&&(req.headers['content-type']!=='application/octet-stream'||!/^\d+$/.test(req.headers['content-length']||'')||Number(req.headers['content-length'])>32768||!/^([0-9a-f]{48})$/.test(req.headers['x-upload-nonce']||'')||!/^0x[0-9a-f]{130}$/i.test(req.headers['x-upload-signature']||'')))return json(res,400,{ok:false,error:'INVALID_UPLOAD_REQUEST'});
  if((write||challenge)&&contract!==gate.contract)return json(res,403,{ok:false,error:'ROUND_NOT_ENABLED'});
  active++;
  try{
   // Receipt views can reuse the exact pinned block just displayed. Never
   // reuse state for any approval or upload action; both recheck independently.
   const cached=snapshotCache.get(contract);
   const reusable=!write&&!challenge&&(path==='/api/receipt'||path==='/api/envelope')&&cached&&Date.now()-cached.at<snapshotTTL;
   const p=reusable?cached.state:await getRound(contract);
   if(!write&&!challenge&&!reusable){
    if(snapshotCache.size>=maxSnapshots&&!snapshotCache.has(contract))snapshotCache.delete(snapshotCache.keys().next().value);
    snapshotCache.set(contract,{state:p,at:Date.now()});
   }
   if(path==='/api/round')return json(res,200,{...p,storageUpload:Boolean(gate?.available(p)),uploadDetails:gate?.info(p)??{enabled:false,mode:'DISABLED',requiresWalletSignature:true}});
   if(challenge)return json(res,200,gate.challenge(p,slot,q.get('sha256')));
   if(write){const chunks=[];let n=0;for await(const b of req){n+=b.length;requireOk(n<=32768,'UPLOAD_SIZE');chunks.push(b);}return json(res,201,await gate.put(p,slot,req.headers['x-upload-nonce'],req.headers['x-upload-signature'],Buffer.concat(chunks)));}
   const r=await receipt(p,slot,getBlob);
   if(path==='/api/receipt')return json(res,200,r.json);
   if(!r.bytes)return json(res,r.json.status==='STORAGE_READ_UNAVAILABLE'?503:r.json.status==='NOT_REGISTERED_AT_BLOCK'?404:422,r.json);
   res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="sealed-quote.age"','X-Ciphertext-Sha256':r.json.fetchedSha256,'X-Arc-Block':String(p.block)});res.end(r.bytes);
  }catch(e){const status=code(e.message);json(res,status,{ok:false,error:status===502?'UPSTREAM_OR_OPERATOR_FAILURE':e.message});}finally{active--;}
 });
 s.requestTimeout=30000;s.headersTimeout=15000;return s;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.PORT||8788);requireOk(Number.isInteger(port)&&port>0&&port<65536,'INVALID_PORT');
 const gate=await configuredGate(process.env);server({gate,publicOrigin:process.env.SG_PUBLIC_ORIGIN||null}).listen(port,'127.0.0.1',()=>console.log('Sealed Grant local API listening on 127.0.0.1:'+port+'; Morse writes '+(gate?'enabled for one authorized test round':'disabled')));
}
