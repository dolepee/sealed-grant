// Actual public archive plus a controlled HTTP 200 missing-state case.
// No product API, wallet, hidden fallback or transaction methods.
const assert=require('node:assert/strict')
const {chromium}=require(process.env.PLAYWRIGHT_CORE)
;(async()=>{
 const {server}=await import('../portal-server/server.mjs')
 const app=server({getRound:()=>{throw Error('offline')},getBlob:()=>{throw Error('offline')}})
 await new Promise(ok=>app.listen(0,'127.0.0.1',ok))
 const base='http://127.0.0.1:'+app.address().port
 const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM,args:['--disable-extensions']})
 try{
  for(const [width,controlled] of [[1280,false],[375,true]]){
   const page=await b.newPage({viewport:{width,height:812},serviceWorkers:'block'})
   const errors=[],calls=[]
   page.on('pageerror',e=>errors.push(String(e)))
   page.setDefaultTimeout(130000)
   await page.route('**/*',route=>{
    const q=route.request(),u=new URL(q.url())
    if(u.origin===base&&q.method()==='GET'&&!u.pathname.startsWith('/api/'))return route.continue()
    calls.push(u.hostname)
    if(['https://api.drand.sh','https://aggregator.walrus-testnet.walrus.space'].includes(u.origin)&&q.method()==='GET')return route.continue()
    if(!['https://arc-testnet.drpc.org','https://rpc.testnet.arc.io'].includes(u.origin)||q.method()!=='POST')return route.abort()
    const batch=[q.postDataJSON()].flat()
    if(batch.length>10||!batch.every(x=>['eth_call','eth_getTransactionReceipt','eth_getBlockByNumber','eth_getCode','eth_chainId'].includes(x.method)))return route.abort()
    if(controlled&&u.hostname==='rpc.testnet.arc.io'&&batch[0].method==='eth_getBlockByNumber')return route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},json:{jsonrpc:'2.0',id:1,result:null}})
    return route.continue()
   })
   await page.goto(base+'/')
   await page.getByRole('link',{name:'Replay the missed award'}).click()
   await page.locator('#checkRescue').waitFor()
   assert(await page.getByRole('link',{name:'Separate award receipt'}).isVisible())
   assert(await page.getByRole('link',{name:'Actual refund receipt'}).isVisible())
   assert.equal(calls.length,0)
   await page.locator('#checkRescue').click()
   if(controlled){
    const restart=page.getByRole('button',{name:'Restart with dRPC'})
    await restart.waitFor({timeout:10000})
    assert.deepEqual(calls,['rpc.testnet.arc.io','rpc.testnet.arc.io'])
    const warning=await page.locator('#readStatus').innerText()
    assert.match(warning,/historical block or state/)
    assert.match(warning,/Stopped at: Checking the contract/)
    assert(await page.locator('#result').isHidden())
    assert(await page.locator('#record').isVisible())
    console.log('PASS HTTP 200 missing block, still recorded, no hidden retry',warning)
    await restart.click()
   }
   await page.waitForFunction(()=>!document.getElementById('checkRescue').disabled)
   const text=await page.locator('#result').innerText()
   if(!text.includes('RECHECKED NOW'))throw Error(await page.locator('#readStatus').innerText())
   assert(text.includes(controlled?'DRPC ON ARC TESTNET':'ARC PUBLIC RPC'))
   assert(text.includes('0.08')&&text.includes('0.02')&&text.includes('0.10')&&text.includes('Too late for A: refused'))
   assert(calls.includes('api.drand.sh')&&calls.includes('aggregator.walrus-testnet.walrus.space'))
   assert.equal(calls.includes('arc-testnet.drpc.org'),controlled)
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   assert.deepEqual(errors,[])
   console.log('PASS',width,text.slice(0,105),calls.length)
   await page.close()
  }
 }finally{await b.close();app.closeAllConnections();app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
