const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

test('A cold visitor can start on the first screen and retry an unavailable historical read', async () => {
  const { server } = await import('../portal-server/server.mjs')
  const app = server({ getRound: () => { throw Error('Product API unavailable') } })
  app.listen(0,'127.0.0.1')
  await once(app,'listening')
  const base = 'http://127.0.0.1:' + app.address().port
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, headless:true })
  try {
    const p = await browser.newPage()
    const errors = [], external=[]
    let response=429
    p.on('pageerror', e => errors.push(e.message))
    await p.route('**/*', r => {
      const url = new URL(r.request().url())
      if (url.origin === base && !url.pathname.startsWith('/api/')) return r.continue()
      external.push(url.hostname)
      const req=r.request().postDataJSON()
      return r.fulfill({status:response,headers:{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'},body:JSON.stringify({jsonrpc:'2.0',id:req.id,result:'0x1'})})
    })
    for (const [width,height] of [[320,568],[375,667],[768,1024],[1280,720],[1440,900]]) {
      await p.setViewportSize({width,height})
      await p.goto(base + '/')
      const start = p.getByRole('link',{name:'Replay the missed award'})
      const bounds = await start.boundingBox()
      assert(bounds && bounds.height >= 44 && bounds.y + bounds.height < height, width + 'px action')
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    await p.setViewportSize({width:375,height:667})
    await p.getByRole('link',{name:'Replay the missed award'}).click()
    await p.locator('#checkRescue').waitFor()
    assert.equal(new URL(p.url()).hash,'#rescue')
    assert.deepEqual(external,[])
    assert.match(await p.locator('#record').innerText(),/NOT A FRESH CHECK/)
    assert.match(await p.locator('#record').innerText(),/Historical simulation/)
    assert(await p.getByRole('link',{name:'Actual refund receipt'}).isVisible())
    await p.locator('#checkRescue').click()
    const alternative=p.getByRole('button',{name:'Restart with dRPC'})
    await alternative.waitFor({timeout:8000})
    assert.deepEqual(external,['rpc.testnet.arc.io'])
    assert(await p.locator('#record').isVisible())
    assert(await p.locator('#result').isHidden())
    // Wrong chain is substantive, not a transport error. Do not offer a fallback.
    response=200
    await alternative.click()
    await p.waitForFunction(()=>!document.getElementById('checkRescue').disabled)
    assert.deepEqual(external,['rpc.testnet.arc.io','arc-testnet.drpc.org'])
    assert(await alternative.isHidden())
    await p.locator('#checkRescue').click()
    await p.waitForFunction(()=>!document.getElementById('checkRescue').disabled)
    assert.deepEqual(external,['rpc.testnet.arc.io','arc-testnet.drpc.org','rpc.testnet.arc.io'])
    assert(await alternative.isHidden())
    assert.match(await p.locator('#readStatus').innerText(),/not verified/)
    assert(await p.locator('#record').isVisible())
    assert(await p.locator('#result').isHidden())
    assert.deepEqual(errors,[])
  } finally {
    await browser.close()
    app.closeAllConnections()
    app.close()
  }
})
