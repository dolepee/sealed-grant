// Read-only. The caller must obtain snapshot from roundView, never from the browser.
const CHAIN=5042002,TOKEN='0x3600000000000000000000000000000000000000';
const PAID='0x737c69225d647e5994eab1a6c301bf6d9232beb2759ae1e27a8966b4732bc489';
const REFUND='0x3d2a04f53164bedf9a8a46353305d6b2d2261410406df3b41f99ce6489dc003c';
const TRANSFER='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
function need(v,code){if(!v)throw new Error('SETTLEMENT_'+code);}
function hex(x,n){need(typeof x==='string'&&new RegExp('^0x[0-9a-f]{'+n+'}$','i').test(x),'INVALID_HEX');return x.toLowerCase();}
function address(x){const a=hex(x,40);need(BigInt(a)!==0n,'ZERO_ADDRESS');return a;}
function decimal(x){need(typeof x==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(x),'INVALID_AMOUNT');return BigInt(x);}
function qty(x){need(typeof x==='string'&&/^0x(0|[1-9a-f][0-9a-f]{0,12})$/i.test(x),'INVALID_QUANTITY');return Number(BigInt(x));}
const tag=n=>'0x'+n.toString(16);
const topicAddr=a=>'0x'+a.slice(2).padStart(64,'0');
export async function verifySettlement({snapshot:s,hash,rpc}){
 hash=hex(hash,64);
 need(s?.ok===true&&s.done===true&&s.funded===true&&s.phase==='FINALIZED','NOT_FINALIZED');
 need(s.chainId===CHAIN&&qty(await rpc('eth_chainId',[]))===CHAIN,'WRONG_CHAIN');
 const contract=address(s.contract),token=address(s.token),sponsor=address(s.sponsor),scope=hex(s.scope,64);
 need(token===TOKEN&&Number.isSafeInteger(s.block)&&s.block>0,'INVALID_SNAPSHOT');
 const snapshotHash=hex(s.blockHash,64);
 const A=address(s.A),B=address(s.B),budget=decimal(s.budget),a=decimal(s.entries.A.opened),b=decimal(s.entries.B.opened);
 need(A!==B&&address(s.entries.A.bidder)===A&&address(s.entries.B.bidder)===B&&budget>0n&&a<=budget&&b<=budget,'INVALID_TERMS');
 const r=await rpc('eth_getTransactionReceipt',[hash]);
 need(r&&hex(r.transactionHash,64)===hash&&address(r.to)===contract&&qty(r.status)===1,'INVALID_RECEIPT');
 const block=qty(r.blockNumber),bh=hex(r.blockHash,64),ti=qty(r.transactionIndex);
 need(block>0&&block<=s.block,'OUTSIDE_SNAPSHOT');
 const header=await rpc('eth_getBlockByNumber',[tag(block),false]);
 need(header&&qty(header.number)===block&&hex(header.hash,64)===bh&&Array.isArray(header.transactions)&&hex(header.transactions[ti],64)===hash,'NONCANONICAL_RECEIPT');
 const pin=block===s.block?header:await rpc('eth_getBlockByNumber',[tag(s.block),false]);
 need(pin&&qty(pin.number)===s.block&&hex(pin.hash,64)===snapshotHash,'NONCANONICAL_SNAPSHOT');
 const stamp=qty(header.timestamp),award=a>0n&&b>0n,winner=award?(a<=b?A:B):null,paid=award?(a<=b?a:b):0n,returned=budget-paid;
 need(Number.isSafeInteger(s.opens)&&Number.isSafeInteger(s.expiry)&&stamp>=(award?s.opens:s.expiry),'PREMATURE_SETTLEMENT');
 const flows=[],expected=[];let events=0,prev=-1;
 if(award)expected.push([topicAddr(winner),paid]);
 if(returned>0n)expected.push([topicAddr(sponsor),returned]);
 need(Array.isArray(r.logs)&&r.logs.length<=512,'INVALID_LOGS');
 for(const l of r.logs){
  const addr=address(l.address);
  if(addr!==token&&addr!==contract)continue;
  const sig=l.topics?.[0]?.toLowerCase();
  if(!((addr===token&&sig===TRANSFER)||(addr===contract&&(sig===PAID||sig===REFUND))))continue;
  need(l.removed!==true&&hex(l.transactionHash,64)===hash&&hex(l.blockHash,64)===bh&&qty(l.blockNumber)===block&&qty(l.transactionIndex)===ti,'UNBOUND_LOG');
  const ix=qty(l.logIndex);need(ix>prev,'LOG_ORDER');prev=ix;
  if(addr===token){
   need(l.topics.length===3,'MALFORMED_TRANSFER');
   if(hex(l.topics[1],64)!==topicAddr(contract))continue;
   need(!events,'LATE_TRANSFER');
   flows.push([hex(l.topics[2],64),BigInt(hex(l.data,64))]);
  }else{
   need(++events===1,'AMBIGUOUS_EVENT');
   need(award?(sig===PAID&&l.topics.length===2&&hex(l.topics[1],64)===topicAddr(winner)&&BigInt(hex(l.data,64))===paid):(sig===REFUND&&l.topics.length===1&&BigInt(hex(l.data,64))===budget),'WRONG_EVENT');
  }
 }
 need(events===1&&flows.length===expected.length&&flows.every(([to,n],i)=>to===expected[i][0]&&n===expected[i][1]),'UNPROVEN_PAYOUT');
 return {verified:true,verification:'arc-v2-settlement-v1',chainId:CHAIN,contract,token,sponsor,scope,hash,block,blockHash:bh,snapshotBlock:s.block,kind:award?'award':'refund',winner,paidMicroUSDC:String(paid),returnedMicroUSDC:String(returned),budgetMicroUSDC:String(budget),explorer:'https://explorer.testnet.arc.io/tx/'+hash};
}
