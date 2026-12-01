// 2026-12-01 生产过程菜单隐藏 7 项 —— 验证脚本 round-02（8090 打包版 jar 内前端）
// 目标:确认 8090 已换新前端(菜单浮层只剩 4 项),并核对页面所加载的 index chunk。
const OUT = 'C:/Users/vigna/ego/hide-prod-process-20261201'

const task = await taskSpace('hide-prod-process-20261201')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/', { timeout: 60000 })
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
  await page.waitForTimeout(7000)
}

const opened = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.leftnav .nav-group')]
  const g = groups.find((el) => (el.textContent || '').includes('生产过程'))
  if (!g) return { ok: false, groups: groups.map((el) => (el.textContent || '').trim()) }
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
await page.screenshot({ path: OUT + '/round-02.png' })
await task.finish({ keep: [] })
