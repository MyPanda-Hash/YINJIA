// round-15: 把页面摆到"截图就绪"状态(ego 的 captureScreenshot 本机坏了,改用系统截屏抓窗口)
// 1) 登录 YJ_TEST(正式库混料记录是空表) 2) 打开混料记录 3) 窗口摆到固定位置与尺寸 4) 表格滚到顶部
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')
const waitFor = async (fn, timeoutMs = 25000, step = 400) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await page.evaluate(fn); if (v) return v } catch { /* 导航中 */ }
    await page.waitForTimeout(step)
  }
  return null
}

// 切到测试账套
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
await page.evaluate(() => { const sel = document.querySelector('.login-form .el-select'); if (sel) sel.click() })
const picked = await waitFor(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  if (!items.length) return ''
  const t = items.find((i) => (i.textContent || '').includes('YJ_TEST'))
  if (!t) return 'NOT-FOUND'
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

// 窗口固定到左上角 1520x980(系统截屏按这个矩形抓)
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w && w.windowId) {
  await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { left: 0, top: 0, width: 1530, height: 980, windowState: 'normal' } })
}
await page.waitForTimeout(1200)
// 表格滚到顶 + 关掉可能挡住内容的提示
await page.evaluate(() => {
  const bw = document.querySelector('.mr-table .el-table__body-wrapper')
  if (bw) bw.scrollTop = 0
})
await page.waitForTimeout(600)
console.log(JSON.stringify(await page.evaluate(() => ({
  rows: document.querySelectorAll('.mr-table .el-table__body tbody tr').length,
  viewport: { w: innerWidth, h: innerHeight },
})), null, 2))
await task.finish({ keep: [] })
