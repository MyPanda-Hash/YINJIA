// 2026-12-07 round-06:禁用浏览器缓存 + 强制整页重载,验证新前端(点图看大图 / 重拍放大)
const OUT = 'C:/Users/Lenovo/ego/selfmade-photo-empty-20261207'
const DOC = '_PROBE_20261207_C'

const entry = (await listTaskSpaces()).find((s) => s.name === 'selfmade-photo-empty-20261207')
const task = entry ? await taskSpace(entry.id) : await taskSpace('selfmade-photo-empty-20261207')
const page = task.page('p1')

await page.cdp('Emulation.setDeviceMetricsOverride', {
  width: 430, height: 2200, deviceScaleFactor: 2, mobile: true,
})
// 关掉 HTTP 缓存,并让下一次导航真的走网络
await page.cdp('Network.enable', {})
await page.cdp('Network.setCacheDisabled', { cacheDisabled: true })

await page.goto('about:blank', { timeout: 20000 })
const stamp = Date.now()
await page.goto(`http://127.0.0.1:8090/?t=${stamp}#/panelx/list/MOBILE_SELFMADE_PHOTO?no=${DOC}`, { timeout: 40000 })
await page.waitForTimeout(7000)

const which = await page.evaluate(() => {
  const scripts = [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'))
  const chunk = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /MobileSelfmadePhoto/.test(n))
  return { entryScript: scripts.find((s) => /index-/.test(s || '')) || '', selfmadeChunk: chunk.slice(-1) }
})

const before = await page.evaluate(() => {
  const box = (el) => (el ? { w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height), font: getComputedStyle(el).fontSize } : null)
  return {
    hasThumb: !!document.querySelector('.sm-face-img'),
    shootBtn: box(document.querySelector('.sm-task-btns .el-button')),
    taskRetake: box(document.querySelector('.sm-btn-retake')),
    miniBtns: [...document.querySelectorAll('.sm-mini-btns .el-button')].slice(0, 2).map(box),
    zoomHint: document.querySelector('.sm-hint-zoom')?.textContent?.trim() || '',
    viewerOpen: !!document.querySelector('.sm-viewer'),
  }
})

let viewer = null
let closedByTap = null
let shotViewer = null
if (before.hasThumb) {
  await page.click('.sm-face-img')
  await page.waitForTimeout(1200)
  viewer = await page.evaluate(() => {
    const v = document.querySelector('.sm-viewer')
    const im = document.querySelector('.sm-viewer-img')
    const r = im?.getBoundingClientRect()
    return {
      open: !!v,
      naturalSize: `${im?.naturalWidth || 0}x${im?.naturalHeight || 0}`,
      shownSize: r ? `${Math.round(r.width)}x${Math.round(r.height)}` : null,
      caption: document.querySelector('.sm-viewer-cap')?.textContent?.trim() || '',
      bg: v ? getComputedStyle(v).backgroundColor : '',
      fixed: v ? getComputedStyle(v).position : '',
    }
  })
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
  shotViewer = await page.screenshot({ path: `${OUT}/round-06-viewer.png` })
  await page.click('.sm-viewer')
  await page.waitForTimeout(700)
  closedByTap = await page.evaluate(() => !document.querySelector('.sm-viewer'))
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const shotPage = await page.screenshot({ path: `${OUT}/round-06-page.png` })

console.log(JSON.stringify({ which, before, viewer, closedByTap, shotViewer, shotPage }, null, 2))
