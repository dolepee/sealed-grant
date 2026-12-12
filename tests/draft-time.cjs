const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core')
const assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),path=require('node:path')
;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM,args:['--disable-extensions']})
 try{
 const p=await browser.newPage({viewport:{width:375,height:810}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort())
 await p.goto(pathToFileURL(path.join(__dirname,'../round.html')).href)
 await p.click('#sixhours');assert.match(await p.innerText('#spanNote'),/valid earliest/)
 await p.fill('#open','2026-12-13T22:01:01')
 await p.click('#sixhours')
 const open=Date.parse('2026-12-13T22:01:01Z')/1000
 const release=1692803367+3*Math.ceil((open-1692803367)/3)
 const end=Date.parse(await p.inputValue('#exp')+'Z')/1000
 assert.equal(end-release,21600)
 assert.match(await p.innerText('#spanNote'),/Draft only/)
 await p.fill('#open','2026-12-13T22:05');assert.match(await p.innerText('#spanNote'),/Check both/)
 assert.deepEqual(errors,[]);console.log('PASS optional six hour unsigned draft, UTC day rollover and stale hint removal')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
