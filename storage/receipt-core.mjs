import {createHash} from 'node:crypto';
import age from 'tlock-js/age/age-reader-writer.js';
import armor from 'tlock-js/age/armor.js';
const {readAge}=age,{decodeArmor}=armor;
const quick='52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
const zero='0'.repeat(64),sha=b=>createHash('sha256').update(b).digest('hex');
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
