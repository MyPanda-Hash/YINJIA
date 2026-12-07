const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(5000)
// 会话过期时自动登录(admin/123456,YJ 正式库)
let state = await page.evaluate(() => ({ hash: location.hash, text: (document.body.innerText || '').slice(0, 400) }))
console.log('before', JSON.stringify(state))
if ((state.text || '').includes('进入系统') || (state.text || '').includes('登录')) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(5000)
  await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/panelx/list/PU_ORDER', { timeout: 30000 })
  await page.waitForTimeout(5000)
}
state = await page.evaluate(() => ({ hash: location.hash, text: (document.body.innerText || '').slice(0, 600) }))
console.log('after', JSON.stringify(state))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-01.png' })
