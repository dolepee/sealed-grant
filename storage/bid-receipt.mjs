// Read-only Arc testnet and public Morse/Walrus receipt. Never asks for secret material.
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {keccak_256} from '@noble/hashes/sha3.js';
import {morseConfig,HttpAggregatorReadAdapter} from '@arcadiasystems/morse-sdk';
import {SuiGrpcClient} from '@mysten/sui/grpc';
const require=createRequire(import.meta.url);
const {readAge}=require('tlock-js/age/age-reader-writer');
const {decodeArmor}=require('tlock-js/age/armor');
const quick='52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
const zero='0'.repeat(64),sha=b=>createHash('sha256').update(b).digest('hex');
const keccak=b=>Buffer.from(keccak_256(b)).toString('hex');
const template={"bytes":3746,"sha":"f12412bc89176dd55cacdfee78cf07aed735e559d05adf26313e504934eb792a","offsets":[[906,2073,2565,2921,3087],[526,1846,1989,2487,3126],[867,1542,2285,2815],[320,1592,2340,2777],[423,1480,1902],[604,1155,2191],[692,1208,2398],[565,1037],[487,999],[731,1304,2035,2527,2684,3039,3163]]};
function ensure(flag,msg){if(!flag)throw Error(msg);}
export function supportedRuntime(hex){
  if(!/^0x(?:[a-f\d]{2})+$/i.test(hex)||hex.length!==template.bytes*2+2)return false;
  const code=Buffer.from(hex.slice(2),'hex');
  for(const group of template.offsets){
    const word=Buffer.from(code.subarray(group[0],group[0]+32));
    for(const offset of group){
      if(!code.subarray(offset,offset+32).equals(word))return false;
      code.fill(0,offset,offset+32);
    }
  }
  return sha(code)===template.sha;
}
export async function inspectEntry({entry,round},get){
  ensure(/^0x[0-9a-f]{256}$/.test(entry),'INVALID_ENTRY_SHAPE');
  const [commit,blob,digest,opened]=entry.slice(2).match(/.{64}/g);
  if([commit,blob,digest,opened].every(x=>x===zero))return {status:'NOT_REGISTERED_AT_BLOCK'};
  ensure([commit,blob,digest].every(x=>x!==zero),'INVALID_ENTRY');
  const walrusBlobId=Buffer.from(blob,'hex').toString('base64url');
  const base={walrusBlobId,commitment:'0x'+commit,registeredSha256:'0x'+digest,openedAtBlock:opened!==zero};
  let bytes;
  try{bytes=Buffer.from(await get(walrusBlobId));}catch{return {...base,status:'STORAGE_READ_UNAVAILABLE'};}
  const fetchedSha256='0x'+sha(bytes), result={...base,bytes:bytes.length,fetchedSha256};
  if(fetchedSha256!==base.registeredSha256)return {...result,status:'CIPHERTEXT_DIGEST_MISMATCH'};
  // Only parse armored AGE. Never call decrypt, even after release.
  if(bytes.length>65536)return {...result,status:'ENVELOPE_TOO_LARGE'};
  try {
    const {header,body}=readAge(decodeArmor(bytes.toString('ascii')));
    const [r]=header.recipients;
    if(header.recipients.length!==1||r?.type!=='tlock'||r.args.length!==2||
       r.args[0]!==String(round)||r.args[1]!==quick||!r.body?.length||!body?.length)
      return {...result,status:'UNEXPECTED_TIMELOCK_HEADER'};
  }catch{return {...result,status:'INVALID_TIMELOCK_ENVELOPE'};}
  return {...result,status:'CIPHERTEXT_AND_HEADER_MATCH',quicknetChain:quick};
}
const run=promisify(execFile);
async function rpc(method,params){
  ensure(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'].includes(method),'read-only');
  const {stdout}=await run('cast',['rpc','--rpc-url','https://rpc.testnet.arc.io','--rpc-timeout','20','--raw',method,JSON.stringify(params)],{timeout:25000,maxBuffer:2500000});
  return JSON.parse(stdout);
}
const address=/^0x[0-9a-f]{40}$/i;
async function main(){
 const [contract,slot,height,...extra]=process.argv.slice(2);
 ensure(address.test(contract)&&['A','B'].includes(slot)&&!extra.length&&(!height||/^(?:0|[1-9][0-9]{0,11})$/.test(height)),'Usage: node bid-receipt.mjs ROUND_ADDRESS A|B [ARC_BLOCK_NUMBER]');
 ensure(BigInt(await rpc('eth_chainId',[]))===5042002n,'WRONG_CHAIN');
 const block=await rpc('eth_getBlockByNumber',[height?'0x'+BigInt(height).toString(16):'latest',false]);
 ensure(block?.hash&&block?.number,'BLOCK_UNAVAILABLE');
 ensure(supportedRuntime(await rpc('eth_getCode',[contract,block.number])),'UNSUPPORTED_ROUND_BYTECODE');
 const call=(sig,arg='')=>rpc('eth_call',[{to:contract,data:'0x'+keccak(Buffer.from(sig)).slice(0,8)+arg},block.number]);
 const [roster,id,opening,closes,expiry,cash]=await Promise.all([call(slot+'()'),call('beaconRound()'),call('openAt()'),call('cutoff()'),call('expiry()'),call('token()')]);
 ensure(cash.toLowerCase().endsWith('3600000000000000000000000000000000000000'),'UNEXPECTED_TOKEN');
 const bidder='0x'+roster.slice(-40), round=BigInt(id),openAt=BigInt(opening);
 ensure(round>0n&&1692803367n+(round-1n)*3n===openAt&&BigInt(closes)<openAt&&openAt<BigInt(expiry),'INCONSISTENT_QUICKNET_SCHEDULE');
 const entry=await call('entries(address)',bidder.slice(2).padStart(64,'0'));
 const cfg=morseConfig({network:'testnet'}),client=new SuiGrpcClient({network:'testnet',baseUrl:cfg.rpcUrl});
 const reader=HttpAggregatorReadAdapter.fromMorseConfig(cfg,client);
 const result=await inspectEntry({entry,round},id=>reader.readBlob(id,{signal:AbortSignal.timeout(25000)}));
 const again=await rpc('eth_getBlockByNumber',[block.number,false]);ensure(block.hash===again?.hash,'BLOCK_CHANGED_RETRY');
 console.log(JSON.stringify({chainId:5042002,contract,roster:slot,bidder,arcBlock:Number(BigInt(block.number)),arcBlockHash:block.hash,arcTime:new Date(Number(BigInt(block.timestamp))*1000).toISOString(),checkedAt:new Date().toISOString(),round:String(round),openAt:new Date(Number(openAt)*1000).toISOString(),...result,decryptionAttempted:false},null,2));
 if(result.status!=='CIPHERTEXT_AND_HEADER_MATCH')process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=2;});
