// round-03: 先看清登录页(占位符/工厂下拉/按钮文案),不猜选择器
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.evaluate(() => localStorage.removeItem('mes_token'))
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.waitForTimeout(3000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => ({
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map((i) => ({
    ph: i.placeholder, type: i.type, cls: i.className,
  })),
  selects: [...document.querySelectorAll('.el-select')].length,
  buttons: [...document.querySelectorAll('button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/round-03-login.png' })
await task.finish({ keep: [] })
