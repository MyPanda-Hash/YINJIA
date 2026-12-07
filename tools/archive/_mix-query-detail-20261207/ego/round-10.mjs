// round-10 — 验证【服务器上跑的那份】(36.140.66.163:8090,jar 内 static)的投料明细
// 期望:明细带 添加比例 / 规格 / 单位 / 合计 —— 即部署后的静态产物确实换了(index-bBTUFAYs.js)
const outDir = 'C:/Users/Lenovo/ego/mix-query-detail-20261207'
const BASE = 'http://36.140.66.163:8090'
const task = await taskSpace('mix-query-detail-20261207')
const page = task.page('p1')

await page.goto(BASE + '/', { timeout: 90000 })
await page.waitForTimeout(4000)
await page.evaluate(async (base) => {
  const r = await fetch(base + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  })
  const j = await r.json(); const d = j.data || j
  if (d && d.token) {
    localStorage.setItem('mes_token', d.token)
    localStorage.setItem('mes_user', JSON.stringify(d.user))
    localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
  }
}, BASE)
await page.reload({ timeout: 120000 })
await page.waitForTimeout(9000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { /* ignore */ }

// 先确认服务器这次吐的是新入口
const entry = await page.evaluate(() => [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')).filter(Boolean))

await page.evaluate(() => { location.hash = '#/panelx/list/MOBILE_MIX_QUERY' })
await page.waitForTimeout(7000)
await page.evaluate(() => {
  const el = document.querySelector('.mq-row input')
  if (!el) return
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  set.call(el, 'T042|20261207|128')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.mq-row button')].find((b) => (b.innerText || '').includes('查询'))
  if (btn) btn.click()
})
await page.waitForTimeout(5000)

const ui = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const lines = [...document.querySelectorAll('.mq-line')]
  return {
    hash: location.hash,
    entryScripts: [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')).filter((s) => s && s.includes('index-')),
    lineCount: lines.length,
    lines: lines.map((l) => txt(l)),
    sum: txt(document.querySelector('.mq-lsum')),
    oldTableHead: document.querySelectorAll('.mq-lhead').length,
  }
})
console.log('entry: ' + JSON.stringify(entry))
console.log(JSON.stringify(ui, null, 2))
await page.screenshot({ path: outDir + '/r10-server-detail.png', fullPage: true })
console.log('shot: ' + outDir + '/r10-server-detail.png')
