/**
 * round-03 — 把标识卡那一列横向滚到可见再截（2026-12-11）
 *
 * 录入页是「横行表」，总列宽 > 视口 ⇒ 标识卡列被横向裁掉。先找到真正在横向滚动的祖先
 * （不是 window），把它滚到最右，再量 / 截 —— 确认加了 `kg` 之后那一行仍在 260px 卡里正常显示。
 */
const OUT = 'D:/workspace/yinjia/_scratch/ego-selfmade-label-kg-20261211'
const { writeFile } = await import('node:fs/promises')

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
})
await page.waitForTimeout(1200)

const scrolled = await page.evaluate(() => {
  const card = document.querySelector('.sme-card')
  const chain = []
  for (let el = card.parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 2) {
      chain.push({
        cls: el.className,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        before: el.scrollLeft,
      })
      el.scrollLeft = el.scrollWidth
    }
  }
  return { chain, rect: (() => { const b = card.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) } })(), vw: window.innerWidth }
})
await page.waitForTimeout(600)
console.log(JSON.stringify(scrolled, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  }
} catch (e) { console.log('restore skip: ' + e.message) }

await page.screenshot({ path: `${OUT}/round-03-entry-scrolled.png` })

const rect = await page.evaluate(() => {
  const b = document.querySelector('.sme-card').getBoundingClientRect()
  if (b.left < 0 || b.right > innerWidth) return null
  return { x: b.left, y: b.top, width: b.width, height: b.height }
})
if (rect) {
  const shot = await page.cdp('Page.captureScreenshot', {
    format: 'png',
    clip: { x: Math.max(0, rect.x - 10), y: Math.max(0, rect.y - 10), width: rect.width + 20, height: rect.height + 20, scale: 2 },
  })
  await writeFile(`${OUT}/round-03-card-closeup.png`, Buffer.from(shot.data, 'base64'))
  console.log('closeup saved')
} else {
  console.log('card still outside viewport, keep window shot only')
}

const rows = await page.evaluate(() => [...document.querySelectorAll('.sme-card-row')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()))
console.log(JSON.stringify({ rows }))
await task.finish({ keep: [] })
console.log('RESULT: OK')
