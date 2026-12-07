// round-07 — 构建产物(preview 4174 → 8091 新后端)上看「混料记录扫码」投料明细
// 期望:表头六列(物料编号/物料名/添加比例/应投重量/实投重量/物料批次),每行六格,
//       名称下面带规格型号、数量带单位,底部有「应投合计 / 实投合计」
const outDir = 'C:/Users/Lenovo/ego/mix-query-detail-20261207'
const BASE = 'http://localhost:4174'
const task = await taskSpace('mix-query-detail-20261207')
const page = task.page('p1')

await page.goto(BASE + '/', { timeout: 60000 })
await page.waitForTimeout(3000)
const login = await page.evaluate(async (base) => {
  const r = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  })
  const j = await r.json()
  const d = j.data || j
  if (d && d.token) {
    localStorage.setItem('mes_token', d.token)
    localStorage.setItem('mes_user', JSON.stringify(d.user))
    localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
  }
  return { status: r.status }
}, BASE)
console.log('login: ' + JSON.stringify(login))
await page.reload({ timeout: 90000 })
await page.waitForTimeout(8000)
await page.evaluate(() => { location.hash = '#/panelx/list/MOBILE_MIX_QUERY' })
await page.waitForTimeout(7000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { /* ignore */ }

const typed = await page.evaluate(() => {
  const el = document.querySelector('.mq-row input')
  if (!el) return { ok: false, inputs: document.querySelectorAll('input').length }
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  set.call(el, 'C-89-04|20261207|159.4')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return { ok: true, value: el.value }
})
console.log('typed: ' + JSON.stringify(typed))
await page.waitForTimeout(400)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.mq-row button')].find((b) => (b.innerText || '').includes('查询'))
  if (btn) btn.click()
})
await page.waitForTimeout(5000)

const ui = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const head = document.querySelector('.mq-lhead')
  const lines = [...document.querySelectorAll('.mq-line')]
  return {
    hash: location.hash,
    elInput: document.querySelectorAll('.el-input').length,
    headCells: head ? [...head.children].map(txt) : [],
    headCols: head ? getComputedStyle(head).gridTemplateColumns : '',
    lineCount: lines.length,
    lines: lines.map((l) => [...l.children].map(txt)),
    sum: txt(document.querySelector('.mq-lsum')),
    err: txt(document.querySelector('.mq-err')),
  }
})
console.log('UI: ' + JSON.stringify(ui, null, 2))
await page.screenshot({ path: outDir + '/r08-mix-query-detail.png', fullPage: true })
console.log('shot: ' + outDir + '/r08-mix-query-detail.png')
