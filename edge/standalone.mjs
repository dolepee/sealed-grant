// Separate no-API preview. It is a supplement, not an in-place replacement
// for the older /portal.html, /round.html or /api/* routes.
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
const base=fileURLToPath(new URL('../',import.meta.url))
assert(process.argv.length===3,'Provide a new, empty target path outside the source tree.')
const target=resolve(process.argv[2])
assert(!target.startsWith(base))
await mkdir(target,{mode:0o700})
await mkdir(join(target,'portal-core'))
const files=['index.html','purchase.png','logo.svg','favicon.svg','style.css','review.html','review.css','review.js','rescue.js','independent.js','payout-check.js','portal-core/portal-core.js','portal-core/THIRD-PARTY-NOTICES.txt']
const manifest={}
async function save(name,bytes){
 await writeFile(join(target,name),bytes,{flag:'wx'})
 manifest[name]=createHash('sha256').update(bytes).digest('hex')
}
for(const name of files){
 let bytes=await readFile(join(base,name))
 if(name==='index.html'){
  let s=bytes.toString()
  s=s.replace(/<script defer src="(release-data|desk)\.js"><\/script>/g,'')
  s=s.slice(0,s.indexOf('<section id="verify-outcomes"'))+s.slice(s.indexOf('<section id="verify-outcomes"')).split('</section>')[0]+'</section></main><footer>Sealed Grant · Recorded testnet purchases · No live wallet actions</footer></body></html>'
  s=s.replace(/<a class="case-action" href="portal\.html#[^"]*">Inspect the original (award|refund) record<\/a>/g,'')
  s=s.replace('The original receipt desk needs its API. The recovery and payment checks above instead use public Arc, Walrus and drand data directly.','The recovery and payment checks use public Arc, Walrus and drand data directly.')
  assert(!/portal\.html|desk\.js|release-data\.js|round\.html/.test(s))
  assert(s.includes('#recover')&&s.includes('#award')&&s.includes('#refund'))
  bytes=Buffer.from(s)
 }
 if(name.endsWith('.html')){
  for(const [,dest] of bytes.toString().matchAll(/(?:src|href)="([^"]+)"/g)){
   if(dest.startsWith('https://')||dest.startsWith('#')||dest==='./'||dest.startsWith('data:'))continue
   assert(files.includes(dest.split('#')[0]),dest)
  }
 }
 await save(name,bytes)
}
const policy="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src https://api.drand.sh https://rpc.testnet.arc.io https://arc-testnet.drpc.org https://aggregator.walrus-testnet.walrus.space; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
await save('_headers',"/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Cache-Control: no-store\n  Content-Security-Policy: "+policy+"\n")
await writeFile(join(target,'candidate.json'),JSON.stringify({status:'Standalone read-only preview candidate. No deployment implied.',base:'3bed0b2b3851c88f6d4e685bab561322a765f709',sha256:manifest},null,2)+'\n',{flag:'wx'})
console.log('Built standalone preview. No deployment performed.')
