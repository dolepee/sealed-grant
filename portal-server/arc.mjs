import {keccak_256} from '@noble/hashes/sha3.js';
import {supportedRuntime,inspectEntry} from '../storage/receipt-core.mjs';
import {morseConfig,HttpAggregatorReadAdapter} from '@arcadiasystems/morse-sdk';
import {SuiGrpcClient} from '@mysten/sui/grpc';
export const TOKEN='0x3600000000000000000000000000000000000000', ZERO='0x'+'0'.repeat(64);
export const address=v=>typeof v==='string'&&/^0x[0-9a-f]{40}$/i.test(v);
export const requireOk=(ok,m)=>{if(!ok)throw Error(m);};
const keccak=v=>Buffer.from(keccak_256(Buffer.from(v))).toString('hex');
const num=v=>{const x=Number(BigInt(v));requireOk(Number.isSafeInteger(x),'INVALID_NUMBER');return x;};
async function boundedResponse(resp,max){
 if(Number(resp.headers.get('content-length'))>max){await resp.body?.cancel();throw Error('UPSTREAM_TOO_LARGE');}
 const parts=[];let n=0;
 for await(const v of resp.body??[]){n+=v.length;requireOk(n<=max,'UPSTREAM_TOO_LARGE');parts.push(v);}
 return Buffer.concat(parts);
}
const ARC=['https://rpc.testnet.arc.io','https://rpc.blockdaemon.testnet.arc.io'];
export async function rpc(method,params,url=ARC[0]){
 requireOk(ARC.includes(url),'UNEXPECTED_RPC');
 requireOk(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'].includes(method),'NOT_READ_ONLY');
 const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(16000),redirect:'manual'});
 requireOk(res.ok,'ARC_UNAVAILABLE');const val=JSON.parse((await boundedResponse(res,1e6)).toString());
 requireOk(val.result!==undefined&&val.result!==null,'ARC_UNAVAILABLE');return val.result;
}
export function calculatePhase(p){
 if(p.done)return 'FINALIZED';
 if(!p.funded)return p.now<p.cutoff?'AWAITING_FUNDING':'UNFUNDED_EXPIRED';
 if(p.now<p.cutoff)return 'REGISTRATION';
 if(p.now<p.opens)return 'LOCKED';
 if(Object.values(p.entries).every(x=>BigInt(x.opened)>0n))return 'AWARD_READY';
 return p.now<p.expiry?'OPENING':'REFUND_READY';
}
export async function roundView(contract,read){
 if(read)return snapshot(contract,read);
 for(let i=0;i<ARC.length;i++){
  try{return await snapshot(contract,(m,p)=>rpc(m,p,ARC[i]));}
  catch(e){if(i===ARC.length-1||!['TypeError','TimeoutError','AbortError'].includes(e.name)&&!['ARC_UNAVAILABLE','BLOCK_CHANGED_RETRY'].includes(e.message))throw e;}
 }
}
async function snapshot(contract,read){
 requireOk(address(contract),'INVALID_CONTRACT');contract=contract.toLowerCase();
 requireOk(BigInt(await read('eth_chainId',[]))===5042002n,'WRONG_CHAIN');
 const header=await read('eth_getBlockByNumber',['latest',false]), block=header.number;
 requireOk(/^0x[0-9a-f]{64}$/i.test(header.hash)&&/^0x[0-9a-f]+$/i.test(block),'INVALID_BLOCK');
 requireOk(supportedRuntime(await read('eth_getCode',[contract,block])),'UNSUPPORTED_ROUND');
 async function call(to,sig,arg='',w=1){const x=await read('eth_call',[{to,data:'0x'+keccak(sig).slice(0,8)+arg},block]);requireOk(new RegExp('^0x[0-9a-f]{'+w*64+'}$','i').test(x),'INVALID_RPC_WORD');return x.toLowerCase();}
 const sigs=['token','sponsor','A','B','scope','budget','cutoff','openAt','expiry','beaconRound','funded','done'];
 const v=Object.fromEntries(await Promise.all(sigs.map(async s=>[s,await call(contract,s+'()')])));
 const addr=x=>{requireOk(/^0x0{24}[0-9a-f]{40}$/.test(x)&&BigInt(x)!==0n,'INVALID_ADDRESS');return '0x'+x.slice(-40);};
 const p={ok:true,chainId:5042002,contract,token:addr(v.token),sponsor:addr(v.sponsor),A:addr(v.A),B:addr(v.B),scope:v.scope,budget:BigInt(v.budget).toString(),funded:BigInt(v.funded)===1n,done:BigInt(v.done)===1n,cutoff:num(v.cutoff),opens:num(v.openAt),expiry:num(v.expiry),round:num(v.beaconRound),now:num(header.timestamp),block:num(block),blockHash:header.hash,entries:{}};
 requireOk(p.token===TOKEN&&p.A!==p.B&&p.scope!==ZERO&&BigInt(p.budget)>0n&&num(v.funded)<=1&&num(v.done)<=1&&(!p.done||p.funded),'INVALID_ROUND');
 requireOk(p.round>0&&1692803367+3*(p.round-1)===p.opens&&p.cutoff<p.opens&&p.opens<p.expiry,'INCONSISTENT_QUICKNET_SCHEDULE');
 const [dec,bal,...rows]=await Promise.all([call(TOKEN,'decimals()'),call(TOKEN,'balanceOf(address)',contract.slice(2).padStart(64,'0')),...['A','B'].map(slot=>call(contract,'entries(address)',p[slot].slice(2).padStart(64,'0'),4))]);
 p.escrowBalance=BigInt(bal).toString();requireOk(num(dec)===6&&(!p.funded||p.done||BigInt(p.escrowBalance)>=BigInt(p.budget)),'INVALID_ESCROW');
 ['A','B'].forEach((k,i)=>{const [digest,blob,ciphertextSha256,amount]=rows[i].slice(2).match(/.{64}/g).map(s=>'0x'+s);const opened=BigInt(amount).toString();requireOk(([digest,blob,ciphertextSha256].every(x=>x!==ZERO)||([digest,blob,ciphertextSha256,amount].every(x=>x===ZERO)))&&BigInt(opened)<=BigInt(p.budget),'INVALID_ENTRY');p.entries[k]={bidder:p[k],digest,blob,ciphertextSha256,opened};});
 requireOk((await read('eth_getBlockByNumber',[block,false])).hash===header.hash,'BLOCK_CHANGED_RETRY');
 p.phase=calculatePhase(p);return p;
}
export function makeMorseReader(){
 const cfg=morseConfig({network:'testnet'}),sui=new SuiGrpcClient({network:'testnet',baseUrl:cfg.rpcUrl});
 const adapter=HttpAggregatorReadAdapter.fromMorseConfig(cfg,sui,{fetch:async(url,opts)=>{
   const res=await fetch(url,{...opts,redirect:'manual'});if(!res.ok){await res.body?.cancel();return new Response(null,{status:res.status});}
   return new Response(await boundedResponse(res,65536),{status:200});
 }});
 return id=>adapter.readBlob(id,{signal:AbortSignal.timeout(25000)});
}
export async function receipt(p,slot,readBlob){
 const e=p.entries[slot];const row='0x'+[e.digest,e.blob,e.ciphertextSha256].map(x=>x.slice(2)).join('')+BigInt(e.opened).toString(16).padStart(64,'0');
 let bytes;const result=await inspectEntry({entry:row,round:p.round},async id=>bytes=Buffer.from(await readBlob(id)));
 return {json:{ok:result.status==='CIPHERTEXT_AND_HEADER_MATCH',chainId:5042002,contract:p.contract,slot,bidder:e.bidder,block:p.block,blockHash:p.blockHash,now:p.now,round:p.round,opens:p.opens,checkedAt:new Date().toISOString(),...result,decryptionAttempted:false},bytes:result.status==='CIPHERTEXT_AND_HEADER_MATCH'?bytes:null};
}
