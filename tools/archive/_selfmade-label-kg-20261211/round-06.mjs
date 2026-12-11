/**
 * round-04 — 同一张标识卡预览的局部截图（2026-12-11）
 *
 * 仪器不同：`Page.captureScreenshot` 的 clip 在本机 ego 上坐标对不上（round-02/03 截到空白），
 * 这里改用页面级 screenshot 的 clip（视口坐标）再试；拿不到就只留整窗图，不硬编造证据。
 */
const OUT = 'D:/workspace/yinjia/_scratch/ego-selfmade-label-kg-20261211'
const task = await taskSpace('selfmade-label-kg-20261211')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 30000 })
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const merges = [...document.querySelectorAll('.sme-merge')]
  setVal(merges[0].querySelector('input'), 'HP-12')
  setVal(merges[1].querySelector('input'), '261111111111')
  setVal(document.querySelector('.sme-qty input'), '175')
  for (let el = document.querySelector('.sme-card').parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 2) el.scrollLeft = el.scrollWidth
  }
})
await page.waitForTimeout(1200)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  }
} catch (e) { console.log('restore skip: ' + e.message) }

const rect = await page.evaluate(() => {
  const b = document.querySelector('.sme-card').getBoundingClientRect()
  return { x: b.left, y: b.top, width: b.width, height: b.height }
})
console.log(JSON.stringify({ rect }))
try {
  await page.screenshot({
    path: `${OUT}/round-06-card-closeup.png`,
    clip: { x: rect.x - 16, y: rect.y - 16, width: rect.width + 32, height: rect.height + 32 },
    scale: 'css',
  })
  console.log('closeup ok')
} catch (e) {
  console.log('page.screenshot clip failed: ' + e.message)
}
await task.finish({ keep: [] })
console.log('RESULT: OK')


