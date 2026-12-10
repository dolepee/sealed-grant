// Read-only Arc testnet and public Morse/Walrus receipt. Never asks for secret material.
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {keccak_256} from '@noble/hashes/sha3.js';
import {morseConfig,HttpAggregatorReadAdapter} from '@arcadiasystems/morse-sdk';
import {SuiGrpcClient} from '@mysten/sui/grpc';
import {supportedRuntime,inspectEntry} from './receipt-core.mjs';
export {supportedRuntime,inspectEntry};
const keccak=b=>Buffer.from(keccak_256(b)).toString('hex');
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
