const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal', width: 1600, height: 1000 } })
  await page.waitForTimeout(800)
} catch (e) { console.log('bounds skip: ' + e.message) }
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('tr')].find((r) => (r.innerText || '').includes('BHC-2026-09-0001'))
  const td = tr && tr.querySelector('td')
  td && td.click()
})
await page.waitForTimeout(5000)
const m = await page.evaluate(() => {
  const sec = [...document.querySelectorAll('.q-section')].find((s) => (s.innerText || '').includes('四．不合格品处理意见'))
  const ta = sec ? sec.querySelector('textarea') : null
  const inner = ta ? ta.getBoundingClientRect() : null
  const wrap = sec ? sec.querySelector('.q-checks-note') : null
  const r = sec ? sec.getBoundingClientRect() : null
  const sheet = document.querySelector('.approval-sheet')
  const sr = sheet ? sheet.getBoundingClientRect() : null
  return {
    win: [window.innerWidth, window.innerHeight],
    sheet: sr ? [Math.round(sr.x), Math.round(sr.width)] : null,
    section: r ? [Math.round(r.x), Math.round(r.width), Math.round(r.height)] : null,
    noteWrap: wrap ? [Math.round(wrap.getBoundingClientRect().width), getComputedStyle(wrap).width, getComputedStyle(wrap).display] : null,
    textarea: inner ? [Math.round(inner.x), Math.round(inner.width), Math.round(inner.height)] : null,
  }
})
console.log(JSON.stringify(m, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-04-wide.png' })
