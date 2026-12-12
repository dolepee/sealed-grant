const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core')
const assert=require('node:assert/strict')
const {once}=require('node:events')
;(async()=>{
 const {spawn}=require('node:child_process')
 const app=spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory',process.argv[2]||'.'],{stdio:['ignore','pipe','ignore']})
 const [ready]=await once(app.stdout,'data')
 const base='http://127.0.0.1:'+String(ready).match(/port (\d+)/)[1]
 let browser
 try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM,args:['--disable-extensions']})
 const errors=[]
 for(const width of [390]){
  const p=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block'})
  p.setDefaultTimeout(55000)
  const origins=new Set()
  p.on('pageerror',e=>{console.error('page error',e.message);errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,300))})
  p.on('requestfailed',r=>console.log('failed',r.url().slice(0,130),r.failure()?.errorText))
  await p.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url())
   if(u.origin===base&&req.method()==='GET'&&!u.pathname.startsWith('/api/'))return r.continue()
   if(['https://rpc.testnet.arc.io','https://api.drand.sh','https://aggregator.walrus-testnet.walrus.space'].includes(u.origin)){
    origins.add(u.origin)
    if(req.method()==='GET'||req.method()==='POST'&&u.hostname==='rpc.testnet.arc.io'&&[req.postDataJSON()].flat().every(x=>['eth_call','eth_getTransactionReceipt','eth_getBlockByNumber','eth_getCode','eth_chainId'].includes(x.method)))return r.continue()
   }
   errors.push('unexpected request '+u.origin+u.pathname);return r.abort()
  })
  const check=async(label,expect)=>{
   const t=Date.now()
   await p.getByRole('link',{name:label}).or(p.getByRole('button',{name:label})).first().click()
   await p.waitForSelector('#result h2')
   await p.waitForFunction(()=>!document.getElementById('award').disabled)
   const result=await p.locator('#result').innerText()
   console.log(width,label,(Date.now()-t)/1000,result.slice(0,260))
   assert(result.includes(expect))
   if(expect.includes('received the advance'))assert(result.includes('A fourth address opened both quotes'))
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  await p.goto(base+'/')
  await check('Recover the missing quote','The missing quote can be recovered.')
  await check('Check what actually happened','Supplier A received the advance.')
  await p.getByRole('button',{name:'Try passing'}).click()
  await p.getByText('Rejected. The genuine file',{exact:false}).waitFor()
  await check('Compare the refund','The buyer got the full advance back.')
  assert.equal(origins.size,3)
  await p.close()
 }
 assert.deepEqual(errors,[])
 }finally{await browser?.close();app.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
