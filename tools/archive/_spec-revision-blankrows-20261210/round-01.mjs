// 规格书「修订记录」只读态 18 行 —— 渲染验收（2026-12-10）
// 复跑：ego-browser nodejs -e "await import('file:///C:/Users/vigna/ego/spec-revision-blankrows-20261210/round-01.mjs')"
const OUT = 'C:/Users/vigna/ego/spec-revision-blankrows-20261210'
const task = await taskSpace('spec-revision-blankrows-20261210')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/RD_SPEC_DOC?docNo=SD-2026-10-0005', { timeout: 30000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }

// 切到「修订记录」页签
const tabInfo = await page.evaluate(() => {
  const tabs = [...document.querySelectorAll('*')].filter((el) => {
    const t = (el.textContent || '').trim()
    return t === '修订记录' && el.children.length === 0
  })
  return { count: tabs.length, tags: tabs.map((e) => e.tagName + '.' + e.className) }
})
console.log('tab:' + JSON.stringify(tabInfo))
await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((e) => (e.textContent || '').trim() === '修订记录' && e.children.length === 0)
  if (el) el.click()
})
await page.waitForTimeout(2500)

const info = await page.evaluate(() => {
  // 找「修订记录」表：表头含 更改内容/更改原因
  const tables = [...document.querySelectorAll('table')]
  const t = tables.find((tb) => (tb.textContent || '').includes('更改内容') && (tb.textContent || '').includes('更改原因'))
  if (!t) return { found: false, tableCount: tables.length }
  const bodyRows = [...t.querySelectorAll('tbody tr')]
  return {
    found: true,
    rows: bodyRows.length,
    firstRow: (bodyRows[0]?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
    lastRow: (bodyRows[bodyRows.length - 1]?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
    seq: bodyRows.map((r) => (r.querySelector('td:nth-child(2)')?.textContent || '').trim()).slice(0, 20),
    emptyMarkRow: bodyRows.filter((r) => (r.textContent || '').trim() === '—').length,
  }
})
console.log('RESULT ' + JSON.stringify(info, null, 2))
await page.screenshot({ path: OUT + '/round-01.png' })
await task.finish({ keep: [] })
