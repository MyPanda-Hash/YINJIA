const task = await createTaskSpace('shipnote-print-20261217')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/SALE_OUT', { timeout: 30000 })
await page.waitForTimeout(3000)
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  login: !!document.querySelector('input[placeholder*="账号"]'),
  body: document.body.innerText.slice(0, 400),
}))
console.log(JSON.stringify(info, null, 2))
if (info.login) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4000)
  await page.goto('http://127.0.0.1:8090/#/panelx/list/SALE_OUT', { timeout: 30000 })
  await page.waitForTimeout(3000)
}
const after = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  body: document.body.innerText.slice(0, 600),
  rows: [...document.querySelectorAll('.el-table__row')].slice(0, 3).map((r) => (r.innerText || '').replace(/\s+/g, ' ').slice(0, 120)),
}))
console.log(JSON.stringify(after, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/shipnote-print-20261217/round-01.png' })
