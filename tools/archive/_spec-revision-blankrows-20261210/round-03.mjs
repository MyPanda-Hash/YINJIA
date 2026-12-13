// round-03:切到「修订记录」后量表格与纸页高度（是否 18 行能装进 A4）
const OUT = 'C:/Users/vigna/ego/spec-revision-blankrows-20261210'
const task = await taskSpace('spec-revision-blankrows-20261210')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/RD_SPEC_DOC?docNo=SD-2026-10-0005', { timeout: 30000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) {}
await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((e) => (e.textContent || '').trim() === '修订记录' && e.children.length === 0)
  if (el) el.click()
})
await page.waitForTimeout(2500)

const m = await page.evaluate(() => {
  const tables = [...document.querySelectorAll('table')].filter((tb) => (tb.textContent || '').includes('更改内容'))
  const t = tables.find((tb) => tb.getBoundingClientRect().height > 0)
  if (!t) return { found: false, n: tables.length }
  const tr = t.getBoundingClientRect()
  const rows = [...t.querySelectorAll('tr')].filter((r) => r.getBoundingClientRect().height > 0)
  const pageEl = t.closest('.record-sheet')
  const pr = pageEl ? pageEl.getBoundingClientRect() : null
  return {
    found: true,
    visibleRows: rows.length,
    rowH: Math.round(rows[rows.length - 1].getBoundingClientRect().height),
    tableTop: Math.round(tr.top),
    tableBottom: Math.round(tr.bottom),
    tableH: Math.round(tr.height),
    pageTop: pr ? Math.round(pr.top) : null,
    pageBottom: pr ? Math.round(pr.bottom) : null,
    pageH: pr ? Math.round(pr.height) : null,
    overflowPastPage: pr ? Math.round(tr.bottom - pr.bottom) : null,
  }
})
console.log('RESULT ' + JSON.stringify(m, null, 2))
const el = await page.$('.record-sheet')
if (el) await el.screenshot({ path: OUT + '/round-03-sheet.png' }).catch(() => {})
await task.finish({ keep: [] })
