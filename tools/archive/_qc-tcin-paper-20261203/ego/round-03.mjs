// round-03: 退出 → 登录页结构体检(工厂下拉怎么点) → 用测试账套 YJ_TEST 登录
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`

await page.evaluate(() => { localStorage.removeItem('mes_token'); localStorage.removeItem('mes_user'); localStorage.removeItem('mes_factory') })
await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

console.log('LOGIN DOM:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    hash: location.hash,
    inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type, val: i.value })),
    selects: [...document.querySelectorAll('.el-select')].map((s) => ({ cls: s.className, text: txt(s) })),
    buttons: [...document.querySelectorAll('button')].map((b) => txt(b)),
  }
})))
await page.screenshot({ path: shot('round-03-login.png') })
console.log('DONE')
