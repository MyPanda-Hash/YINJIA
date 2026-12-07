// round-11: 本机 5173(vite → 8090 新包)回归:4 道工序的工单(GD-2026-10-0228#3 / 测试账套)
const task = await taskSpace('mobile-report-4ops-20261204')
const pages = await task.pages()
const page = pages.find((p) => p.label === 'p1') || pages[0]

await page.goto('http://localhost:5173/?t=' + Date.now() + '#/panelx/list/MOBILE_REPORT', { timeout: 30000 })
await page.waitForTimeout(4000)
console.log('URL: ' + (await page.url()))
const atLogin = await page.evaluate(() => location.hash.includes('login'))
console.log('login needed: ' + atLogin)

await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('工单'))
  if (!el) return 'no input'
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, 'GD-2026-10-0228'); el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(400)
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '查询'); if (b) b.click() })
await page.waitForTimeout(4500)

const st = await page.evaluate(() => {
  const t = (el) => (el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : '')
  return {
    wo: t(document.querySelector('.mp-wo-no')),
    route: [...document.querySelectorAll('.mp-kv')].map(t).filter((x) => x.includes('工艺路线') || x.includes('当前工序')),
    cards: [...document.querySelectorAll('.mp-op')].map((c) => ({ text: t(c), w: Math.round(c.getBoundingClientRect().width) })),
    many: (document.querySelector('.mp-ops') || {}).className,
    qty: (document.querySelector('.mp-qty input') || {}).value,
    warn: t(document.querySelector('.mp-warn')),
  }
})
console.log(JSON.stringify(st, null, 2))

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 844, deviceScaleFactor: 2, mobile: true })
await page.waitForTimeout(1200)
const m = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.mp-op')]
  return {
    widths: cards.map((c) => Math.round(c.getBoundingClientRect().width)),
    tops: cards.map((c) => Math.round(c.getBoundingClientRect().top)),
    scrollW: document.documentElement.scrollWidth,
    vw: window.innerWidth,
  }
})
console.log('mobile375: ' + JSON.stringify(m))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) {}
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-report4/round-11-5173-375.png' })
await page.cdp('Emulation.clearDeviceMetricsOverride', {})
