// round-09 — 手机宽度(390×844)看「混料记录扫码」投料明细:比例/规格/单位/合计都要在,
// 且卡片不许被撑出横向滚动
const outDir = 'C:/Users/Lenovo/ego/mix-query-detail-20261207'
const BASE = 'http://localhost:4174'
const task = await taskSpace('mix-query-detail-20261207')
const page = task.page('p1')

await page.goto(BASE + '/', { timeout: 60000 })
await page.waitForTimeout(2500)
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
await page.reload({ timeout: 90000 })
await page.waitForTimeout(7000)
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await page.evaluate(() => { location.hash = '#/panelx/list/MOBILE_MIX_QUERY' })
await page.waitForTimeout(6000)

await page.evaluate(() => {
  const el = document.querySelector('.mq-row input')
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  set.call(el, 'C-89-04|20261207|159.4')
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
  const card = document.querySelector('.mq-lsum') ? document.querySelector('.mq-lsum').closest('.mq-card') : null
  return {
    vw: window.innerWidth,
    lineCount: lines.length,
    lines: lines.map((l) => txt(l)),
    sum: txt(document.querySelector('.mq-lsum')),
    // 横向溢出检查:卡片内容宽度不得超过可视区
    cardScrollW: card ? card.scrollWidth : 0,
    cardClientW: card ? card.clientWidth : 0,
    bodyScrollW: document.body.scrollWidth,
    pageOverflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
  }
})
console.log(JSON.stringify(ui, null, 2))
// 滚到明细处再截
await page.evaluate(() => {
  const el = document.querySelector('.mq-lsum')
  if (el) el.scrollIntoView({ block: 'center' })
})
await page.waitForTimeout(800)
await page.screenshot({ path: outDir + '/r09-mobile-detail.png' })
console.log('shot: ' + outDir + '/r09-mobile-detail.png')
