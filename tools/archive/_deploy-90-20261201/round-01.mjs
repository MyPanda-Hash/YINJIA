// 2026-12-01 部署 #90 线上验收:生产 8090 左栏「生产过程」应只剩 4 项
// 只读:登录 admin 后悬停菜单分组,读数 + 截图;不改任何数据。
const OUT = 'D:/workspace/yinjia/_scratch/ego-prod-menu-20261201'

const task = await taskSpace('prod-menu-verify-20261201')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/', { timeout: 60000 })
await page.waitForTimeout(5000)

const loggedIn = await page.evaluate(() => !!document.querySelector('.leftnav'))
if (!loggedIn) {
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
  await page.waitForTimeout(8000)
}

const opened = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.leftnav .nav-group')]
  const g = groups.find((el) => (el.textContent || '').includes('生产过程'))
  if (!g) return { ok: false, groups: groups.map((el) => (el.textContent || '').trim()).slice(0, 20) }
  g.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
  return { ok: true }
})
await page.waitForTimeout(1500)

const info = await page.evaluate(() => {
  const card = document.querySelector('.leftnav .fly-card')
  const items = card ? [...card.querySelectorAll('.card-item')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()) : []
  const bundles = [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')).filter(Boolean)
  return { hasCard: !!card, items, bundles, hash: location.hash, loggedIn: !!document.querySelector('.leftnav') }
})
console.log(JSON.stringify({ opened, ...info }, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  }
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
await page.screenshot({ path: OUT + '/round-01.png' })
await task.finish({ keep: [] })
