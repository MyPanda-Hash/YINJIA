// round-43.mjs — 复核:选中老单据(PL2611180001)时,纸面上方出现「为什么这几格空」的说明条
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

const clicked = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const doc = [...document.querySelectorAll('.mr-doc')].find((el) => txt(el.querySelector('.mr-doc-no')) === 'PL2611180001')
  if (doc) { doc.click(); return true }
  return false
})
await page.waitForTimeout(3000)
const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const note = document.querySelector('.mr-legacy')
  const first = document.querySelector('.mr-sheet tbody tr')
  return {
    picked: txt(document.querySelector('.mr-picked') || ''),
    legacyNote: txt(note || {}),
    noteVisible: !!note && note.getBoundingClientRect().height > 0,
    docCells: first ? [...first.querySelectorAll('.mr-doc-cell')].map(txt) : [],
  }
})
console.log(JSON.stringify({ clicked, out }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r43-legacy-note.png' })
