import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const server=await readFile('portal-server/server.mjs','utf8');
const names=/const STATIC = new Set\(\('([^']+)'\)/.exec(server)[1].split(' ');
await mkdir('edge/assets/storage',{recursive:true});
for(const name of names)await copyFile(['portal-core.js','THIRD-PARTY-NOTICES.txt'].includes(name)?'portal-core/'+name:name,'edge/assets/'+name);
const headers=names.filter(n=>n.endsWith('.html')).concat(['/']).map(n=>{const rule=n==='/'?'/' : '/'+n;return rule+"\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'"+(n==='portal.html'?' https://api.drand.sh':'')+"; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'\n";});await writeFile('edge/assets/_headers',headers.join('\n'));
