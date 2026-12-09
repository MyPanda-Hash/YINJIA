const task = await taskSpace('yinjia-prod-approval-fix-20261209')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/login', { timeout: 60000 })
await page.waitForTimeout(3500)

const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    if (!el) return false
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }
  const ins = [...document.querySelectorAll('input')]
  const acc = ins.find((i) => (i.placeholder || '').includes('登录账号'))
  const pwd = ins.find((i) => (i.placeholder || '').includes('登录密码'))
  return {
    list: ins.map((i) => (i.placeholder || '(无)') + '/' + i.type),
    acc: setVal(acc, 'admin'),
    pwd: setVal(pwd, '123456'),
  }
})
console.log('filled=' + JSON.stringify(filled))
await page.waitForTimeout(500)
const clicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) { btn.click(); return true }
  return false
})
console.log('clicked=' + clicked)
await page.waitForTimeout(7000)
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
})), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/yinjia-prod-approval-fix-20261209/round-03.png' })
