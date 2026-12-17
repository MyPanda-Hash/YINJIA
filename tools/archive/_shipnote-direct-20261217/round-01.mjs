const task = await createTaskSpace('shipnote-direct-20261217')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/SALE_OUT', { timeout: 30000 })
await page.waitForTimeout(2500)
let login = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))
if (login) {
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
  await page.waitForTimeout(3500)
  await page.goto('http://127.0.0.1:8090/#/panelx/list/SALE_OUT', { timeout: 30000 })
  await page.waitForTimeout(2500)
}
const before = await page.evaluate(() => ({
  hash: location.hash,
  prefRaw: localStorage.getItem('yj.print.paper.default'),
  title: document.title,
}))
console.log('before:', JSON.stringify(before))
// 打开「打印」下拉
const opened = await page.evaluate(() => {
  const grp = [...document.querySelectorAll('.tb-group')].find((g) => (g.innerText || '').includes('打印'))
  const caret = grp?.querySelector('.tb-caret')
  if (caret) { caret.click(); return true }
  return false
})
console.log('opened:', opened)
await page.waitForTimeout(600)
// 拦 window.print
await page.evaluate(() => { window.__printCalled = 0; window.print = () => { window.__printCalled++ } })
// 点「出货单」
const clicked = await page.evaluate(() => {
  const it = [...document.querySelectorAll('.ctx-item')].find((el) => (el.innerText || '').trim() === '出货单')
  if (!it) return { hit: false, items: [...document.querySelectorAll('.ctx-item')].map((e) => (e.innerText || '').trim()) }
  it.click()
  return { hit: true }
})
console.log('clicked:', JSON.stringify(clicked))
await page.waitForTimeout(1800)
const out = await page.evaluate(() => {
  const host = document.getElementById('yj-print-host')
  const dialogShown = [...document.querySelectorAll('.el-dialog')].some((d) => (d.innerText || '').includes('出货单') && d.offsetParent !== null)
  return {
    printCalled: window.__printCalled,
    hostExists: !!host,
    dialogShown,
    firstStyle: host?.querySelector('style')?.textContent?.slice(0, 110) || '',
    paperRule: document.getElementById('yj-print-paper')?.textContent || '',
    prefAfter: localStorage.getItem('yj.print.paper.default'),
    title: document.title,
  }
})
console.log('out:', JSON.stringify(out, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/shipnote-direct-20261217/round-01.png' })
// 还原本机偏好(不留下取证痕迹)
const orig = before.prefRaw
await page.evaluate((v) => { if (v === null) localStorage.removeItem('yj.print.paper.default'); else localStorage.setItem('yj.print.paper.default', v) }, orig)
