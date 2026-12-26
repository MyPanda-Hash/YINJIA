const task = await useTaskSpace('qc-catalog-approved-blue-20261226')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_CATALOG', { timeout: 30000 })
await page.waitForSelector('body', { timeout: 15000 })
await page.waitForTimeout(1500)
// Ensure login factory is the TEST ledger if a factory picker is visible
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const user = ins.find((i) => (i.placeholder || '').includes('账号'))
  const pass = ins.find((i) => (i.placeholder || '').includes('密码'))
  if (user && pass) {
    setVal(user, 'admin')
    setVal(pass, '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  }
})
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1400),
})), null, 2))
