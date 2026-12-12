import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const server=await readFile('portal-server/server.mjs','utf8');
const names=/const STATIC = new Set\(\('([^']+)'\)/.exec(server)[1].split(' ');
await mkdir('edge/assets/portal-core',{recursive:true});
await mkdir('edge/assets/storage',{recursive:true});
for(const name of names)await copyFile(['portal-core.js','THIRD-PARTY-NOTICES.txt'].includes(name)?'portal-core/'+name:name,'edge/assets/'+name);
const headers=names.filter(n=>n.endsWith('.html')).concat(['/']).map(n=>{const rule=n==='/'?'/' : '/'+n;return rule+"\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'"+(n==='review.html'?' https://api.drand.sh https://rpc.testnet.arc.io https://arc-testnet.drpc.org https://aggregator.walrus-testnet.walrus.space':n==='portal.html'?' https://api.drand.sh':'')+"; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'\n";});await writeFile('edge/assets/_headers',headers.join('\n'));

const git=args=>execFileSync('git',args,{encoding:'utf8'}).trim();
const commit=git(['rev-parse','HEAD']);
if (!/^[0-9a-f]{40}$/.test(commit) || git(['status','--porcelain','--untracked-files=no'])) {
  throw Error('Build the release from a clean commit, not an edited checkout.');
}
const sha256=async name=>createHash('sha256').update(await readFile('edge/assets/'+name)).digest('hex');
const assets=Object.fromEntries(await Promise.all([...names].sort().map(async name=>[name,await sha256(name)])));
await writeFile('edge/assets/release.json',JSON.stringify({
  commit, source:'https://github.com/dolepee/sealed-grant/tree/'+commit, mode:'read-only-testnet', assets
},null,2)+'\n');
