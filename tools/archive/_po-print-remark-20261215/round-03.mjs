// round-03:会话过期 → 自动登录(admin/123456,登录工厂 YJ=正式库)后进采购订单
const task = await taskSpace(16)
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 60000 })
await page.waitForTimeout(3000)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
  const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
  if (acc) setVal(acc, 'admin')
  if (pwd) setVal(pwd, '123456')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(6000)
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  overlay: !!document.querySelector('vite-error-overlay'),
  user: (document.querySelector('.user, .u-name, .topbar .name') || {}).textContent || '',
})), null, 2))
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER?docNo=YJ-20261119-01', { timeout: 60000 })
await page.waitForTimeout(7000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  overlay: !!document.querySelector('vite-error-overlay'),
  docChip: (document.querySelector('.doc-chip') || {}).textContent || '',
  toolButtons: [...document.querySelectorAll('.tb-main, .toolbar-query-btn')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 20),
  detailRows: document.querySelectorAll('.el-table__row').length,
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-print-remark-20261215/round-03-panel.png' })
