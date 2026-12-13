// round-03: 悬停「测试记录」→ 读卡片分组 → 截图
const task = await taskSpace('rd-summary-group-20261210')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/RD_FILTER_EFF', { timeout: 30000 })
await page.waitForTimeout(4000)

// 会话过期则自动登录(admin / 123456)
if (await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))) {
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
    ;[...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))?.click()
  })
  await page.waitForTimeout(6000)
}

// 研发管理默认已展开;直接把鼠标移到「测试记录」上(用真实坐标,避免合成事件漏 Vue 监听)
const box = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.nav-module')].find((x) => (x.textContent || '').includes('测试记录'))
  if (!el) return null
  el.scrollIntoView({ block: 'center' })
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
})
if (box) {
  await page.mouse.move(box.x, box.y)
} else {
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('.nav-module')].find((x) => (x.textContent || '').includes('测试记录'))
    el?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
  })
}
await page.waitForTimeout(1500)

const info = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    hash: location.hash,
    cardGroups: [...document.querySelectorAll('.fly-card .card-group')].map((g) => ({
      title: txt(g.querySelector('.card-group-title')),
      items: [...g.querySelectorAll('.card-item')].map(txt),
    })),
  }
})
console.log(JSON.stringify(info, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/rd-summary-group-20261210/round-03.png' })
await page.waitForTimeout(300)
await task.finish({ keep: [] })
