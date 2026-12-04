// round-11.mjs — 复核版式:17 列是否一屏铺满(无横向滚动)、时间是否按词边界折行、右七列有值
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

// 刷新列表 → 选最新那张(PL2612040001)
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('.mr-side-btns button')].find((b) => txt(b).includes('查询'))
  if (btn) btn.click()
})
await page.waitForTimeout(2500)
const clicked = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const doc = [...document.querySelectorAll('.mr-doc')].find((el) => txt(el.querySelector('.mr-doc-no')) === 'PL2612040001')
  if (doc) { doc.click(); return true }
  const first = document.querySelector('.mr-doc')
  if (first) { first.click(); return 'first' }
  return false
})
await page.waitForTimeout(3000)

const geo = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const wrap = document.querySelector('.mr-paper-wrap')
  const table = document.querySelector('.mr-sheet')
  const timeCell = [...document.querySelectorAll('.mr-sheet .mr-doc-cell')].find((td) => /^\d{4}-\d{2}-\d{2}/.test(txt(td)))
  return {
    clicked: true,
    picked: txt(document.querySelector('.mr-picked') || ''),
    wrapClient: wrap ? wrap.clientWidth : 0,
    wrapScroll: wrap ? wrap.scrollWidth : 0,
    horizontalScroll: wrap ? wrap.scrollWidth - wrap.clientWidth : 0,
    tableWidth: table ? Math.round(table.getBoundingClientRect().width) : 0,
    tableHeight: table ? Math.round(table.getBoundingClientRect().height) : 0,
    timeCellText: timeCell ? txt(timeCell) : '',
    timeCellLines: timeCell ? Math.round(timeCell.getBoundingClientRect().height / 16) : 0,
    docCells: [...document.querySelectorAll('.mr-sheet .mr-doc-cell')].map(txt),
  }
})
console.log(JSON.stringify({ clicked, geo }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r11-fit.png' })
