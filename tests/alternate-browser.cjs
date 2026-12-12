// Simulate only the primary 429, then use public Arc testnet data through dRPC, Walrus and drand.
const {chromium}=require(process.env.PLAYWRIGHT_CORE)
const {once}=require('node:events')
const assert=require('node:assert/strict')
;(async()=>{
const {server}=await import('../portal-server/server.mjs')
const app=server({getRound:()=>{throw Error('offline')},getBlob:()=>{throw Error('offline')}})
app.listen(0,'127.0.0.1');await once(app,'listening')
const base='http://127.0.0.1:'+app.address().port
const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM,args:['--disable-extensions']})
try{
const p=await b.newPage({serviceWorkers:'block'})
const errors=[],calls=[]
p.on('pageerror',e=>errors.push(String(e)))
p.setDefaultTimeout(110000)
await p.route('**/*',r=>{
 const q=r.request(),u=new URL(q.url())
 if(u.origin===base&&q.method()==='GET'&&!u.pathname.startsWith('/api/'))return r.continue()
 calls.push(u.hostname)
 if(u.hostname==='rpc.testnet.arc.io')return r.fulfill({status:429,headers:{'Access-Control-Allow-Origin':'*','Content-Type':'application/json'},body:'{}'})
 if(['https://api.drand.sh','https://aggregator.walrus-testnet.walrus.space'].includes(u.origin)&&q.method()==='GET')return r.continue()
 if(u.origin==='https://arc-testnet.drpc.org'&&q.method()==='POST'&&[q.postDataJSON()].flat().length<=10&&[q.postDataJSON()].flat().every(x=>['eth_call','eth_getTransactionReceipt','eth_getBlockByNumber','eth_getCode','eth_chainId'].includes(x.method)))return r.continue()
 return r.abort()
})
for(const [width,height] of [[1280,800],[375,812]]){
 await p.setViewportSize({width,height})
 await p.goto(base+'/')
 await p.getByRole('link',{name:'Replay the missed award'}).click()
 await p.locator('#checkRescue').waitFor()
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
}
assert.equal(calls.length,0)
await p.locator('#checkRescue').click()
await p.getByRole('button',{name:'Restart with dRPC'}).waitFor({timeout:8000})
assert.deepEqual(calls,['rpc.testnet.arc.io'])
assert.equal(await p.locator('#record').isVisible(),true)
await p.getByRole('button',{name:'Restart with dRPC'}).click()
await p.waitForFunction(()=>!document.getElementById('checkRescue').disabled)
assert.match(await p.locator('#result').innerText(),/RECHECKED NOW · DRPC ON ARC TESTNET/)
console.log((await p.locator('#result').innerText()).slice(0,670))
assert.equal(await p.locator('#record').isVisible(),false)
assert.deepEqual(errors,[])
assert(calls.includes('api.drand.sh')&&calls.includes('aggregator.walrus-testnet.walrus.space'))
assert.equal(calls.filter(x=>x==='rpc.testnet.arc.io').length,1)
console.log('PASS',calls.filter(x=>x==='arc-testnet.drpc.org').length)
}finally{await b.close();app.closeAllConnections();app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
