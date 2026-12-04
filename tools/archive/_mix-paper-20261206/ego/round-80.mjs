// round-80.mjs — 线上(生产库)部署后验收:两个新手机页 + 打印类型
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
try { await page.cdp('Network.clearBrowserCache', {}) } catch (e) { console.log('clear cache skip: ' + e.message) }
await page.goto('http://36.140.66.163:8090/index.html?cb=' + Date.now() + '#/panelx/list/MOBILE_MIX_CONFIRM', { timeout: 60000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const script = [...document.querySelectorAll('script[src]')].map((s) => s.src).join(',')
  return {
    url: location.href,
    hash: location.hash,
    entryChunk: (script.match(/assets\/index-[A-Za-z0-9_\-]+\.js/) || [''])[0],
    title: txt(document.querySelector('.mc-title') || ''),
    sub: txt(document.querySelector('.mc-sub') || ''),
    body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
  }
})
console.log('线上混料完成确认: ' + JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r80-live-confirm.png' })

// 混料记录扫码页
await page.goto('http://36.140.66.163:8090/index.html?cb=' + Date.now() + '#/panelx/list/MOBILE_MIX_QUERY', { timeout: 60000 })
await page.waitForTimeout(4000)
const info2 = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    title: txt(document.querySelector('.mq-title') || ''),
    placeholder: document.querySelector('.mq-row input')?.placeholder || '',
    body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
  }
})
console.log('线上混料记录扫码: ' + JSON.stringify(info2, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r80-live-query.png' })
