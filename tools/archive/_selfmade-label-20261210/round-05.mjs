// round-05: 找出真正的横向滚动容器，滚到最右后截图标识卡预览。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')
const page = task.page('p1')
const { writeFileSync } = await import('node:fs')

const probe = await page.evaluate(() => {
  const out = []
  let el = document.querySelector('.sme-page') || document.querySelector('.sme-table')
  while (el) {
    const cs = getComputedStyle(el)
    out.push({
      tag: el.tagName, cls: String(el.className || '').slice(0, 60),
      sw: el.scrollWidth, cw: el.clientWidth, overflowX: cs.overflowX,
    })
    el = el.parentElement
  }
  return out
})
console.log(JSON.stringify(probe, null, 2))

const res = await page.evaluate(() => {
  let el = document.querySelector('.sme-page')
  const chain = []
  while (el) {
    if (el.scrollWidth > el.clientWidth + 4) {
      el.scrollLeft = el.scrollWidth
      chain.push({ tag: el.tagName, cls: String(el.className || '').slice(0, 40), sl: el.scrollLeft })
    }
    el = el.parentElement
  }
  return chain
})
console.log(JSON.stringify(res, null, 2))
await page.waitForTimeout(600)
await page.screenshot({ path: DIR + '/round-05-entry-card.png' })

const rect = await page.evaluate(() => {
  const el = document.querySelector('.sme-qr-cell')
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, width: r.width, height: r.height, vw: window.innerWidth }
})
console.log(JSON.stringify(rect))
const dpr = await page.evaluate(() => window.devicePixelRatio)
const width = Math.min(rect.width, Math.max(0, rect.vw - Math.max(0, rect.x)))
if (width > 20) {
  const cap = await page.cdp('Page.captureScreenshot', {
    format: 'png', clip: { x: Math.max(0, rect.x), y: Math.max(0, rect.y), width, height: rect.height, scale: Math.min(2, dpr || 1) },
  })
  if (cap && cap.data) writeFileSync(DIR + '/round-05-card-crop.png', Buffer.from(cap.data, 'base64'))
  console.log('cropped ' + width)
}
