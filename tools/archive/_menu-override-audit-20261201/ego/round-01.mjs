// 2026-12-01 取证:服务器左栏菜单里「不合格品处理单(来料)」应挂在 品质管理 > 来料品质,且不在 智能供应链 > 采购管理
const task = await taskSpace('qc-menu-fix-20261201')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/', { timeout: 60000 })
await page.waitForTimeout(4000)

// 有登录页就自动登录(YJ = 正式库)
const loggedIn = await page.evaluate(() => {
  const ins = [...document.querySelectorAll('input')]
  const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
  if (!acc) return true
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  setVal(acc, 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
  return false
})
console.log('loginNeeded=' + !loggedIn)
await page.waitForTimeout(6000)

const nav = await page.evaluate(() => {
  const titles = [...document.querySelectorAll('.el-menu .el-sub-menu__title, .el-menu .el-menu-item')]
    .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  return { hash: location.hash, count: titles.length, titles }
})
console.log(JSON.stringify(nav, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-menu-fix-20261201/round-01-root.png' })
