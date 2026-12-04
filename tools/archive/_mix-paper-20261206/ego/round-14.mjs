// round-14.mjs — 最终版式复核:清缓存硬刷新 → 选中 PL2612040001 → 量「是否一屏 17 列(无横向滚动)」
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
try { await page.cdp('Network.clearBrowserCache', {}) } catch (e) { console.log('clear cache skip: ' + e.message) }
await page.goto('http://127.0.0.1:8090/index.html?cb=' + Date.now() + '#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const chunk = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /MixRecordList/.test(n)))
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('.mr-side-btns button')].find((b) => txt(b).includes('查询'))
  if (btn) btn.click()
})
await page.waitForTimeout(2500)
const picked = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const doc = [...document.querySelectorAll('.mr-doc')].find((el) => txt(el.querySelector('.mr-doc-no')) === 'PL2612040001')
  const el = doc || document.querySelector('.mr-doc')
  if (el) { el.click(); return txt(el.querySelector('.mr-doc-no')) }
  return ''
})
await page.waitForTimeout(3000)
const geo = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const wrap = document.querySelector('.mr-paper-wrap')
  return {
    picked: txt(document.querySelector('.mr-picked') || ''),
    wrapClient: wrap ? wrap.clientWidth : 0,
    horizontalScroll: wrap ? wrap.scrollWidth - wrap.clientWidth : -1,
    tableWidth: Math.round((document.querySelector('.mr-sheet') || { getBoundingClientRect: () => ({ width: 0 }) }).getBoundingClientRect().width),
    docCells: [...document.querySelectorAll('.mr-sheet .mr-doc-cell')].map(txt),
    allHeaders: [...document.querySelectorAll('.mr-sheet thead th')].map(txt).join('|'),
  }
})
console.log(JSON.stringify({ chunk, picked, geo }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r14-final.png' })
