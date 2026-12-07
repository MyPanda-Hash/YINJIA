const task = await taskSpace('mobile-report-4ops-20261204')
const pages = await task.pages()
const page = pages.find((p) => p.label === 'p1') || pages[0]
await page.goto('http://localhost:5173/?t=' + Date.now() + '#/panelx/list/MOBILE_REPORT', { timeout: 30000 })
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('工单'))
  if (!el) return
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, 'GD-2026-10-0228'); el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(400)
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '查询'); if (b) b.click() })
await page.waitForTimeout(4000)
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 844, deviceScaleFactor: 2, mobile: true })
await page.waitForTimeout(1200)
const m = await page.evaluate(() => {
  const t = (el) => (el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : '')
  const cards = [...document.querySelectorAll('.mp-op')]
  return {
    js: [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'))[0],
    cards: cards.map((c) => ({ text: t(c), w: Math.round(c.getBoundingClientRect().width), h: Math.round(c.getBoundingClientRect().height) })),
    flows: [...document.querySelectorAll('.mp-op-flow')].map((f) => ({ txt: t(f), h: Math.round(f.getBoundingClientRect().height), sw: f.scrollWidth, cw: f.clientWidth })),
    scrollW: document.documentElement.scrollWidth,
    vw: window.innerWidth,
  }
})
console.log(JSON.stringify(m, null, 2))
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }) } catch (e) {}
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-report4/round-13-375.png' })
await page.cdp('Emulation.clearDeviceMetricsOverride', {})
