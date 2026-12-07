// round-02 — 已称重后的样子(测试库里临时插了一行 wo_semi_print id=7,截图后立即删除)
// 期望:状态「已打印」/ 称重区只给一句提示 + 不再给称重按钮 / 成品行是「成品 + 重量 + 补打 + 重新过秤」
const outDir = 'C:/Users/Lenovo/ego/semi-weigh-single-20261207'
const BASE = 'http://localhost:5173'
const DOC = 'PL2611180001'
const task = await taskSpace('semi-weigh-single-20261207')
const page = task.page('p1')

await page.goto(BASE + '/', { timeout: 45000 })
await page.waitForTimeout(3000)
await page.evaluate(async (base) => {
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
}, BASE)
await page.reload({ timeout: 90000 })
await page.waitForTimeout(7000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { /* ignore */ }

await page.evaluate((doc) => { location.hash = '#/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=' + doc + '&from=mix' }, DOC)
await page.waitForTimeout(6000)

const state = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const body = txt(document.querySelector('.sd'))
  return {
    hash: location.hash,
    state: txt(document.querySelector('.sd-state')),
    inputNumberCount: document.querySelectorAll('.el-input-number').length,
    submitStillThere: !!document.querySelector('.sd-submit'),
    tips: [...document.querySelectorAll('.sd-qty-tip')].map(txt),
    lines: [...document.querySelectorAll('.sd-line')].filter(vis).map(txt),
    buttons: [...document.querySelectorAll('.sd-line-btns .el-button')].map(txt),
  }
})
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: outDir + '/r02-weighed.png', fullPage: true })
console.log('shot: ' + outDir + '/r02-weighed.png')
