// round-01 — 半成品称重页改成「一件成品、只认电子秤、点一下就提交」(2026-12-07 用户口径)
// 地址:5173(vite 源码即时生效);账套:YJ_TEST(测试库 —— 正式库 wo_mixing_list 是 0 行)
// 只读:本机没有电子秤,按钮本来就该是 disabled,本轮不写库。
const outDir = 'C:/Users/Lenovo/ego/semi-weigh-single-20261207'
const BASE = 'http://localhost:5173'
const DOC = 'PL2610210002'
const task = await taskSpace('semi-weigh-single-20261207')
const page = task.page('p1')

await page.goto(BASE + '/', { timeout: 45000 })
await page.waitForTimeout(3500)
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
  return { status: r.status, factory: d && d.user && d.user.factory }
}, BASE)
console.log('login: ' + JSON.stringify(login))
await page.reload({ timeout: 90000 })
await page.waitForTimeout(8000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { /* ignore */ }

await page.evaluate((doc) => { location.hash = '#/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=' + doc + '&from=mix' }, DOC)
await page.waitForTimeout(6000)

const state = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const cards = [...document.querySelectorAll('.sd-card')].filter(vis)
  return {
    hash: location.hash,
    title: txt(document.querySelector('.sd-title')),
    state: txt(document.querySelector('.sd-state')),
    // 手填重量的控件必须一个都没有
    inputNumberCount: document.querySelectorAll('.el-input-number').length,
    weightInputs: [...document.querySelectorAll('.sd input')].map((i) => ({ ph: i.placeholder, val: i.value })),
    // 称重区
    weighCard: cards.length ? txt(cards[1]) : '',
    submit: (() => {
      const b = document.querySelector('.sd-submit')
      return b ? { text: txt(b), disabled: b.disabled || b.classList.contains('is-disabled') } : null
    })(),
    tips: [...document.querySelectorAll('.sd-qty-tip')].map(txt),
    // 成品区
    pieceCard: cards.length > 2 ? txt(cards[2]) : '',
    body: txt(document.querySelector('.sd')).slice(0, 900),
  }
})
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: outDir + '/r01-weigh-page.png', fullPage: true })
console.log('shot: ' + outDir + '/r01-weigh-page.png')
