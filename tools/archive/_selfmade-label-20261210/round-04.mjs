// round-04: 录入页横向滚动容器是 .sme-page（不是 window）→ 滚到最右再截标识卡预览。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')
const page = task.page('p1')
const { writeFileSync } = await import('node:fs')

await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(3000)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const byPh = (kw) => ins.find((i) => (i.placeholder || '').includes(kw))
  setVal(byPh('BK1-D/10'), 'BK1-D/10')
  setVal(byPh('261025'), '261025')
  setVal(byPh('25.5'), '12.5')
})
await page.waitForTimeout(2000)

const pos = await page.evaluate(() => {
  const pageEl = document.querySelector('.sme-page')
  pageEl.scrollLeft = pageEl.scrollWidth
  return { scrollLeft: pageEl.scrollLeft, max: pageEl.scrollWidth - pageEl.clientWidth }
})
console.log(JSON.stringify(pos))
await page.waitForTimeout(600)
await page.screenshot({ path: DIR + '/round-04-entry-card.png' })

// 卡片按视口坐标裁剪（滚动后重新取 rect）
const rect = await page.evaluate(() => {
  const el = document.querySelector('.sme-qr-cell')
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, width: r.width, height: r.height, viewportW: window.innerWidth }
})
console.log(JSON.stringify(rect))
const dpr = await page.evaluate(() => window.devicePixelRatio)
const clip = {
  x: Math.max(0, rect.x),
  y: Math.max(0, rect.y),
  width: Math.min(rect.width, Math.max(0, rect.viewportW - Math.max(0, rect.x))),
  height: rect.height,
  scale: Math.min(2, dpr || 1),
}
if (clip.width > 20) {
  const cap = await page.cdp('Page.captureScreenshot', { format: 'png', clip })
  if (cap && cap.data) writeFileSync(DIR + '/round-04-card-crop.png', Buffer.from(cap.data, 'base64'))
  console.log('cropped ' + clip.width + 'x' + clip.height)
} else {
  console.log('clip too small: ' + JSON.stringify(clip))
}
