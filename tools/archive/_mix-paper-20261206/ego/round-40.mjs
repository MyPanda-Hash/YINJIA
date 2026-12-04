// round-40.mjs — 复核左栏「不再超出」:正式库(空列表)下量栏宽/日期控件边界
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
try { await page.cdp('Network.clearBrowserCache', {}) } catch (e) { console.log('clear cache skip: ' + e.message) }
await page.goto('http://127.0.0.1:8090/index.html?cb=' + Date.now() + '#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const geo = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const side = document.querySelector('.mr-side')
  const rect = side.getBoundingClientRect()
  const dateBox = document.querySelector('.mr-side-dates')
  const dateRect = dateBox ? dateBox.getBoundingClientRect() : null
  const inputs = [...document.querySelectorAll('.mr-side-dates .el-input, .mr-side-dates .el-date-editor')]
    .map((el) => Math.round(el.getBoundingClientRect().width))
  const kw = document.querySelector('.mr-side-filter .el-input')
  return {
    sideWidth: Math.round(rect.width),
    sideRight: Math.round(rect.right),
    sideScrollW: side.scrollWidth,
    sideClientW: side.clientWidth,
    overflowPx: side.scrollWidth - side.clientWidth,
    dateBoxWidth: dateRect ? Math.round(dateRect.width) : 0,
    dateBoxRight: dateRect ? Math.round(dateRect.right) : 0,
    dateBoxInsideSide: dateRect ? dateRect.right <= rect.right + 0.5 : null,
    dateInputWidths: inputs,
    keywordWidth: kw ? Math.round(kw.getBoundingClientRect().width) : 0,
    expandBtn: txt(document.querySelector('.mr-side-expand') || {}),
    emptyText: txt(document.querySelector('.mr-side-empty') || {}),
  }
})
console.log(JSON.stringify(geo, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r40-side-fit.png' })
