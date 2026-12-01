// round-16:状态列按行验收(正确的取法:合并列会让 td 下标漂移,状态格一律取**行内最后一个 td**)
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

const state = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  const out = rows.map((tr) => {
    const tds = [...tr.children]
    const last = tds[tds.length - 1]
    const texts = tds.map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
    return {
      tdCount: tds.length,
      docNo: texts.find((t) => /^YJ-[0-9]/.test(t || '')) || '',
      status: (last.textContent || '').replace(/\s+/g, ' ').trim(),
      statusRowspan: last.getAttribute('rowspan'),
      cells: texts,
    }
  })
  return { dialog: true, rows: out, sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim() }
})

// 只看「组内不止一行」的单据,把每行的状态列出来(证明一行一格)
const groups = []
if (state.dialog) {
  let cur = null
  for (const r of state.rows) {
    if (r.docNo) { cur = { doc: r.docNo, lines: [] }; groups.push(cur) }
    if (cur) cur.lines.push({ status: r.status, tdCount: r.tdCount, rowspan: r.statusRowspan, cells: r.cells })
  }
}
const multi = groups.filter((g) => g.lines.length > 1).slice(0, 3)
const distinct = groups.filter((g) => new Set(g.lines.map((l) => l.status)).size > 1).slice(0, 3)
console.log(JSON.stringify({ sum: state.sum, groupCount: groups.length, multi, mixedStatusGroups: distinct }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-16.png' })
