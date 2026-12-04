// round-42.mjs — 展开左栏 + 选一张单:纸面保持可读宽度(自己横向滚动),不被压成 47px/列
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

// 选第一张单(纸面出来)
await page.evaluate(() => { const el = document.querySelector('.mr-doc'); if (el) el.click() })
await page.waitForTimeout(3000)
const narrow = await page.evaluate(() => {
  const wrap = document.querySelector('.mr-paper-wrap')
  const tbl = document.querySelector('.mr-sheet')
  return {
    sideW: Math.round(document.querySelector('.mr-side').getBoundingClientRect().width),
    wrapClient: wrap ? wrap.clientWidth : 0,
    wrapScroll: wrap ? wrap.scrollWidth : 0,
    tableW: tbl ? Math.round(tbl.getBoundingClientRect().width) : 0,
    timeColW: Math.round((document.querySelector('.mr-sheet .mr-doc-cell:nth-child(11)') || { getBoundingClientRect: () => ({ width: 0 }) }).getBoundingClientRect().width),
  }
})
console.log('窄栏(收起): ' + JSON.stringify(narrow))

// 展开左栏
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('.mr-side-expand')].find((b) => txt(b).includes('展开'))
  if (btn) btn.click()
})
await page.waitForTimeout(1200)
const wide = await page.evaluate(() => {
  const wrap = document.querySelector('.mr-paper-wrap')
  const tbl = document.querySelector('.mr-sheet')
  return {
    sideW: Math.round(document.querySelector('.mr-side').getBoundingClientRect().width),
    wrapClient: wrap ? wrap.clientWidth : 0,
    wrapScroll: wrap ? wrap.scrollWidth : 0,
    tableW: tbl ? Math.round(tbl.getBoundingClientRect().width) : 0,
    horizontalScrollable: wrap ? wrap.scrollWidth > wrap.clientWidth : false,
  }
})
console.log('展开: ' + JSON.stringify(wide, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r42-wide-paper.png' })

// 收起,恢复"一屏 17 列"
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('.mr-side-expand')].find((b) => txt(b).includes('收起'))
  if (btn) btn.click()
})
await page.waitForTimeout(1000)
const back = await page.evaluate(() => {
  const wrap = document.querySelector('.mr-paper-wrap')
  return { sideW: Math.round(document.querySelector('.mr-side').getBoundingClientRect().width), scrollable: wrap ? wrap.scrollWidth - wrap.clientWidth : 0 }
})
console.log('收起: ' + JSON.stringify(back))
