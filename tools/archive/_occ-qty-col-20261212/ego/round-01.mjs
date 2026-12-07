const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/login', { timeout: 60000 })
await page.waitForTimeout(4000)

// 需要登录就先登录(factory 默认 YJ = 正式库)
const needLogin = await page.evaluate(() => !!document.querySelector("input[placeholder*='账号']"))
if (needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const u = ins.find((i) => (i.placeholder || '').includes('账号'))
    const p = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (u) setVal(u, 'admin')
    if (p) setVal(p, '123456')
  })
  await page.waitForTimeout(500)
  const btn = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
    if (b) { b.click(); return true }
    return false
  })
  console.log('login clicked=' + btn)
  await page.waitForTimeout(6000)
}

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 60000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rows = [...document.querySelectorAll('.el-table__body-wrapper tbody tr')]
  const hit = rows.filter((r) => txt(r).includes('YJ-20261111-06'))
  return {
    hash: location.hash,
    rowCount: rows.length,
    hitCount: hit.length,
    hitText: hit.map((r) => txt(r).slice(0, 200)),
    hitButtons: hit.map((r) => [...r.querySelectorAll('button')].map((b) => txt(b))),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-01-list.png' })
