const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8091/#/panelx/list/SUPPLIER_PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(5000)
let needLogin = await page.evaluate(() => !!document.querySelector('input[type="password"]'))
if (needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const a = ins.find((i) => (i.placeholder || '').includes('账号')) || ins[0]
    const p = ins.find((i) => i.type === 'password')
    if (a) setVal(a, 'admin')
    if (p) setVal(p, '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(7000)
  await page.goto('http://127.0.0.1:8091/#/panelx/list/SUPPLIER_PU_ORDER', { timeout: 30000 })
  await page.waitForTimeout(5000)
}
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  dateEditor: document.querySelectorAll('.dsr-date .el-date-editor').length,
  dateText: (document.querySelector('.dsr-date')?.innerText || '').trim(),
  rail: (document.querySelector('.doc-select-rail')?.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
  buttons: [...document.querySelectorAll('button')].map(b => (b.textContent || '').trim()).filter(Boolean).slice(0, 60),
  bodyLen: document.body.innerText.length,
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-02.png' })
