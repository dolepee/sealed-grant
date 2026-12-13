import {address,makeMorseReader,roundView,receipt} from '../portal-server/arc.mjs';
const cache=new Map();let minute=0,count=0,active=0;
export default {async fetch(req,env){
 const url=new URL(req.url),p=url.pathname,q=url.searchParams;
 const json=(s,v)=>Response.json(v,{status:s,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 const fail=(s,error)=>json(s,{ok:false,error});
 if(p==='/'){
  // Same asset and connect policy as the submitted review link, without a redirect.
  url.pathname='/review.html';
  const page=await env.ASSETS.fetch(new Request(url,req));
  if(!page.ok||!page.body)return page;
  const root='https://sealedgrant.dolepee.com/';
  return new HTMLRewriter()
   .on('link[rel="canonical"]',{element(el){el.setAttribute('href',root);}})
   .on('meta[property="og:url"]',{element(el){el.setAttribute('content',root);}})
   .transform(page);
 }
 if(!p.startsWith('/api/'))return env.ASSETS.fetch(req);
 if((req.method==='POST'&&p==='/api/envelope')||p==='/api/upload-challenge')return fail(403,'UPLOAD_DISABLED');
 if(req.method!=='GET')return fail(405,'METHOD_NOT_ALLOWED');
 if(!['/api/round','/api/receipt','/api/envelope'].includes(p))return fail(404,'NOT_FOUND');
 const keys=p==='/api/round'?['contract']:['contract','slot'];
 if([...q.keys()].some(k=>!keys.includes(k))||keys.some(k=>q.getAll(k).length!==1)||!address(q.get('contract'))||(keys.includes('slot')&&!['A','B'].includes(q.get('slot'))))return fail(400,'INVALID_PARAMETERS');
 const m=Math.floor(Date.now()/60000);if(m!==minute){minute=m;count=0;}if(++count>150||active>=12)return fail(429,'BUSY_RETRY');active++;
 const c=q.get('contract').toLowerCase();
 try{const v=cache.get(c),hit=p!=='/api/round'&&v&&Date.now()-v.t<20000;
 const s=hit?v.s:await roundView(c);
 if(!hit){if(cache.size>=64&&!cache.has(c))cache.delete(cache.keys().next().value);cache.set(c,{t:Date.now(),s});}
 if(p==='/api/round')return json(200,{...s,storageUpload:false,uploadDetails:{enabled:false,mode:'DISABLED',requiresWalletSignature:true}});
 const r=await receipt(s,q.get('slot'),makeMorseReader());
 if(p==='/api/receipt')return json(200,r.json);
 if(!r.bytes)return json(r.json.status==='STORAGE_READ_UNAVAILABLE'?503:r.json.status==='NOT_REGISTERED_AT_BLOCK'?404:422,r.json);
 return new Response(r.bytes,{headers:{'Cache-Control':'no-store','Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="sealed-quote.age"','X-Ciphertext-Sha256':r.json.fetchedSha256,'X-Arc-Block':String(s.block)}});
 }catch(e){return fail(['UNSUPPORTED_ROUND','INVALID_ROUND','INVALID_ESCROW','INCONSISTENT_QUICKNET_SCHEDULE'].includes(e.message)?422:502,['UNSUPPORTED_ROUND','INVALID_ROUND','INVALID_ESCROW','INCONSISTENT_QUICKNET_SCHEDULE'].includes(e.message)?e.message:'UPSTREAM_OR_OPERATOR_FAILURE');}finally{active--;}
}};
