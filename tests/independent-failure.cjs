// Playwright real public reads with one source deliberately offline per scenario.
const assert=require('node:assert/strict')
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core')
const {once}=require('node:events')
;(async()=>{
 const {server}=await import('../portal-server/server.mjs')
 const {cases}=await import('../independent.js')
 const app=server({getRound:()=>{throw Error('API offline')},getBlob:()=>{throw Error('API offline')}})
 app.listen(0,'127.0.0.1');await once(app,'listening')
 const base='http://127.0.0.1:'+app.address().port
 let browser
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM,args:['--disable-extensions']})
  const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'})
  p.setDefaultTimeout(55000)
  let offline='arc',api=0
  await p.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url())
   if(u.origin===base&&u.pathname.startsWith('/api/')){api++;return r.abort()}
   if(u.origin===base&&req.method()==='GET')return r.continue()
   if(u.hostname==='rpc.testnet.arc.io'&&req.method()==='POST'&&[req.postDataJSON()].flat().every(x=>['eth_call','eth_getTransactionReceipt','eth_getBlockByNumber','eth_getCode','eth_chainId'].includes(x.method))){
    if(offline==='arc'&&req.postDataJSON().method==='eth_getBlockByNumber')return r.abort()
    return r.continue()
   }
   if(u.hostname==='aggregator.walrus-testnet.walrus.space'&&req.method()==='GET'){
    if(offline==='walrus'&&u.pathname.endsWith('Tb8e4lh-fYLIBdXZgVKzcw2_wTuH1lnAx7B_NDz7GAI'))return r.fulfill({status:404,body:'',headers:{'Access-Control-Allow-Origin':'*'}})
    return r.continue()
   }
   if(u.hostname==='api.drand.sh'&&req.method()==='GET'&&offline!=='drand')return r.continue()
   return r.abort()
  })
  const awaitResult=async text=>{
   await p.waitForSelector('#result h2')
   await p.waitForFunction(()=>!document.getElementById('award').disabled)
   const content=await p.locator('#result').innerText()
   assert(content.includes(text),content)
   console.log('PASS',offline,text)
   return content
  }
  await p.goto(base+'/review.html#recover')
  await awaitResult('Not verified.')
  offline='walrus';await p.locator('#recover').click()
  const gap=await awaitResult('Quote evidence incomplete.')
  assert(gap.includes('through Walrus.')&&!gap.includes('accepted a simulated opening'))
  offline='drand';await p.locator('#award').click()
  const failed=await awaitResult('Quote evidence incomplete.')
  assert(failed.includes('Quicknet')&&failed.includes('payment receipt')&&!failed.includes('Both opened prices match'))
  offline='none'
  await p.locator('#own summary').click()
  await p.fill('#input',cases.refund.hash)
  await p.click('#lookup button')
  await awaitResult('The buyer got the full advance back.')
  assert.equal(api,0)
 }finally{await browser?.close();app.closeAllConnections();app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
