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
    const errors = []
    p.on('pageerror', e => errors.push(e.message))
    await p.route('**/*', r => {
      const url = new URL(r.request().url())
      if (url.origin === base && !url.pathname.startsWith('/api/')) return r.continue()
      return r.abort()
    })
    for (const [width,height] of [[320,568],[375,667],[768,1024],[1280,720],[1440,900]]) {
      await p.setViewportSize({width,height})
      await p.goto(base + '/')
      const start = p.getByRole('link',{name:'Recover the missing quote'})
      const bounds = await start.boundingBox()
      assert(bounds && bounds.height >= 44 && bounds.y + bounds.height < height, width + 'px action')
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    await p.setViewportSize({width:375,height:667})
    await p.getByRole('link',{name:'Recover the missing quote'}).click()
    await p.getByRole('heading',{name:'Not verified.'}).waitFor({timeout:8000})
    assert.equal(new URL(p.url()).hash,'#recover')
    assert.equal(await p.locator('.flows').count(),0)
    assert(await p.getByRole('button',{name:'Retry this check'}).isVisible())
    assert.deepEqual(errors,[])
  } finally {
    await browser.close()
    app.closeAllConnections()
    app.close()
  }
})
