// Public Dec 10 filing evidence. No archive RPC, price decryption or wallet.
import {readFileSync} from 'node:fs'
import {inspectEntry} from './receipt-core.mjs'
import {SuiGrpcClient} from '@mysten/sui/grpc'
import assert from 'node:assert/strict'
const c=new SuiGrpcClient({network:'testnet',baseUrl:'https://fullnode.testnet.sui.io:443'})
const round='0xad9969a2ba75ddccfdd122f1f0d3136161e79c61'
const create='0x50ae343e8e91ab5c96e8ed0342d9e3995a872ebdaf3480af60975bd3959344b0'
const morse='0x3bb8773c55b5bfde6c3821da52afd038a52e6a6ac586d5106013144f3aa7747f::recipient_file::RecipientFile'
const cert='0xd84704c17fc870b8764832c535aa6b11f21a95cd6f5bb38a9b07d2cf42220c66::events::BlobCertified'
const fixed={
 A:['0x02dd2b483141defa25e758de414ae494c4a8a91dd403d74a9a74c8715063bc2d','EuHgtkpKEPkjCYoJMUU5dDbrW6Apd2CQD1r3nWaRgpXR','0xc7e0e20609e5a4456778b8d9bd9c4bbe68f4b765e2d54a59adb2e1548e4f7090'],
 B:['0xe9b18462d964dfefdb46ea2b36bf17f1dd916febdca1426d329773e99c31a8d6','2mVHzShk1CinwU9Dj26KGk7TaGHtgeU9qHUMcd92uGpB','0xbcfa083adc3798e9504c17f2983ede512b2e144c0e8d005f84272cb313978f01']
}

async function get(url){
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)})
 assert(response.ok,'Public source unavailable')
 return response
}
async function tx(hash){
 const data=await (await get('https://explorer.testnet.arc.io/api/v2/transactions/'+hash)).json()
 assert(data.hash===hash&&data.status==='ok'&&data.result==='success'&&String(data.value)==='0')
 return data
}
const creation=await tx(create)
assert(creation.created_contract.hash.toLowerCase()===round)
const build=JSON.parse(readFileSync(new URL('../sponsor/round-build.json',import.meta.url)))
assert.equal(creation.raw_input.slice(0,-576),build.creationBytecode)
const words=creation.raw_input.slice(-576).match(/.{64}/g)
const addr=i=>{assert(words[i].startsWith('0'.repeat(24)));return '0x'+words[i].slice(24)}
const [cutoff,release,expiry,beacon]=words.slice(3,7).map(hex=>Number(BigInt('0x'+hex)))
assert.equal(addr(0),'0x3600000000000000000000000000000000000000')
assert.deepEqual([cutoff,release,expiry,beacon],[0x6b1a8102,0x6b1a817a,0x6b1a82a6,34698610])
assert(release===1692803367+3*(beacon-1)&&BigInt('0x'+words[8])===100000n)
assert.equal((await c.getChainIdentifier()).chainIdentifier,'69WiPg3DAQiwdxfncX6wYQ2siKwAe6L9BZthQea3JNMD')
const rows=[]
for(const [k,[objectId,digest,hash]] of Object.entries(fixed)){
 const [{object:file},{Transaction:t},registration]=await Promise.all([
  c.getObject({objectId,include:{json:true}}),
  c.getTransaction({digest,include:{events:true,transaction:true}}),tx(hash)])
 const m=file.json,created=Number(m.created_at_ms),filed=Date.parse(registration.timestamp)/1000
 assert(file.objectId===objectId&&file.type===morse&&m.name==='sealed-'+round+'-'+k&&Number(m.size)===1064)
 const bytes=Buffer.from(m.blob_id,'base64'),id=bytes.toString('base64url')
 assert(bytes.length===32&&created/1000<filed&&filed<cutoff)
 assert(t.status.success&&t.digest===digest&&t.transaction.sender===m.owner)
 assert(t.events.some(x=>x.eventType===morse+'Created'&&x.json.file===objectId&&x.json.name===m.name))
 assert(t.events.some(x=>x.eventType===cert&&x.json.object_id===m.blob_object_id&&x.json.blob_id===BigInt('0x'+Buffer.from(bytes).reverse().toString('hex')).toString()))
 assert(registration.from.hash.toLowerCase()===addr(k==='A'?1:2)&&registration.to.hash.toLowerCase()===round)
 assert(/^0x4da274fd[0-9a-f]{192}$/.test(registration.raw_input))
 const entry='0x'+registration.raw_input.slice(10)+'0'.repeat(64)
 const ciphertext=Buffer.from(await (await get('https://aggregator.walrus-testnet.walrus.space/v1/blobs/'+id)).arrayBuffer())
 const checked=await inspectEntry({entry,round:beacon},async requested=>{assert.equal(requested,id);return ciphertext})
 assert.equal(checked.status,'CIPHERTEXT_AND_HEADER_MATCH')
 assert.equal(checked.bytes,1064)
 rows.push({k,id,entry,ciphertext,morse:new Date(created).toISOString(),arc:new Date(filed*1000).toISOString(),secondsEarly:cutoff-filed})
}
assert.notEqual(rows[0].id,rows[1].id)
const wrong=await inspectEntry({entry:rows[0].entry,round:beacon},async()=>rows[1].ciphertext)
assert.equal(wrong.status,'CIPHERTEXT_DIGEST_MISMATCH')
console.table(rows.map(({k,morse,arc,secondsEarly})=>({k,morse,arc,secondsEarly})))
console.log('Both filed before',new Date(cutoff*1000).toISOString(),'· B substituted for A refused. Filing only, not payment.')
