// round-17: 登录测试账套 → 打开混料记录 → 表格滚到指定位置(SCROLL=top|bottom),窗口摆左上角
// 供系统截屏(PowerShell GDI)抓 ego 窗口用
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')
const SCROLL = String(process.env.SCROLL || 'top')
const waitFor = async (fn, timeoutMs = 25000, step = 400) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await page.evaluate(fn); if (v) return v } catch { /* 导航中 */ }
    await page.waitForTimeout(step)
  }
  return null
}

await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.evaluate(() => localStorage.removeItem('mes_token')).catch(() => {})
await page.reload({ timeout: 40000 }).catch(async () => { await page.goto('http://localhost:5173/#/login', { timeout: 40000 }) })
await waitFor(() => !!([...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('登录账号'))))
await page.evaluate(() => {
  const setVal = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('登录账号')), 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('登录密码')), '123456')
})
await page.evaluate(() => { const s = document.querySelector('.login-form .el-select'); if (s) s.click() })
const picked = await waitFor(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  if (!items.length) return ''
  const t = items.find((i) => (i.textContent || '').includes('测试库'))
  if (!t) return 'NOT-FOUND:' + items.map((i) => (i.textContent || '').trim()).join('|')
  t.click()
  return (t.textContent || '').trim()
})
console.log('factory: ' + picked)
await page.waitForTimeout(500)
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('进入系统')); if (b) b.click() })
await waitFor(() => !location.hash.includes('/login'))

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 40000 })
await waitFor(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length > 0)
await page.waitForTimeout(1500)

// 表格滚动:top = 顶部;bottom = 滚到底(露出"未保存"草稿组与最后一张单)
await page.evaluate((mode) => {
  const bw = document.querySelector('.mr-table .el-table__body-wrapper')
  if (bw) bw.scrollTop = mode === 'bottom' ? bw.scrollHeight : 0
}, SCROLL)
await page.waitForTimeout(700)

const w = await page.cdp('Browser.getWindowForTarget', {})
if (w && w.windowId) {
  await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { left: 0, top: 0, windowState: 'normal' } })
}
await page.waitForTimeout(900)
console.log(JSON.stringify(await page.evaluate(() => ({
  scroll: process.env.SCROLL,
  rows: document.querySelectorAll('.mr-table .el-table__body tbody tr').length,
  firstDoc: ((document.querySelector('.mr-table .el-table__body tbody tr td') || {}).innerText || '').trim(),
  zoom: document.body.style.zoom || '1',
})), null, 2))
await task.finish({ keep: [] })
