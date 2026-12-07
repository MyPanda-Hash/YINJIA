const task = await taskSpace('pu-line-remark-20261210')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/login', { timeout: 45000 })
await page.waitForTimeout(4000)
await page.evaluate(() => {
  localStorage.removeItem('mes_token'); localStorage.removeItem('mes_user'); localStorage.removeItem('mes_factory')
})
await page.goto('http://36.140.66.163:8090/#/login', { timeout: 45000 })
await page.reload()
await page.waitForTimeout(5000)

await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const acct = ins.find((i) => (i.placeholder || '').includes('登录账号') || (i.placeholder || '').includes('账号'))
  const pwd = ins.find((i) => (i.placeholder || '').includes('登录密码') || (i.placeholder || '').includes('密码'))
  if (acct) setVal(acct, 'admin')
  if (pwd) setVal(pwd, '123456')
})
await page.waitForTimeout(700)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(8000)
console.log('登录后 =', await page.evaluate(() => JSON.stringify({ hash: location.hash, factory: localStorage.getItem('mes_factory') })))

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(10000)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }

// 选一张有行备注的单
const clicked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('tr')]
  const t = rows.find((tr) => (tr.innerText || '').includes('YJ-20261121-08'))
  if (!t) return 'not-found'
  t.click(); return 'clicked'
})
console.log('点单 =', clicked)
await page.waitForTimeout(7000)

const detail = await page.evaluate(() => {
  const clean = (s) => (s || '').replace(/[⇅▲▼]/g, '').replace(/\s+/g, '').trim()
  const tables = [...document.querySelectorAll('.el-table')]
  const dt = tables.find((t) => (t.querySelector('.el-table__header')?.innerText || '').includes('物料编码'))
  if (!dt) return { found: false }
  const heads = [...dt.querySelectorAll('.el-table__header th')].map((th) => clean(th.innerText))
  const idx = heads.indexOf('备注')
  const rows = [...dt.querySelectorAll('.el-table__body tbody tr')]
    .filter((tr) => (tr.innerText || '').trim())
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim()))
  return { found: true, 备注列下标: idx, 列数: heads.length, rows: rows.map((c) => ({ 物料编码: c[1], 备注: c[idx] })) }
})
console.log(JSON.stringify(detail, null, 2))

await page.evaluate(() => {
  const tables = [...document.querySelectorAll('.el-table')]
  const dt = tables.find((t) => (t.querySelector('.el-table__header')?.innerText || '').includes('物料编码'))
  for (const el of dt.querySelectorAll('.el-scrollbar__wrap')) el.scrollLeft = el.scrollWidth
})
await page.waitForTimeout(1000)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pu-line-remark-20261210/round-10-server.png' })
