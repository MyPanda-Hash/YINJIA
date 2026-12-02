// round-22: 「投料数量/差异」固定右侧后复核 —— 合并单元格是否仍对、右固定列是否对齐、窄屏滚动时数值可见
const fs = await import('node:fs')
const OUT = 'C:/Users/Lenovo/ego/mix-record-20261202'
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4500)

const m = await page.evaluate(() => {
  const wrap = document.querySelector('.mr-table .el-table__body-wrapper')
  const heads = [...document.querySelectorAll('.mr-table .el-table__header-wrapper th')].map((th) => (th.innerText || '').trim())
  const rows = [...document.querySelectorAll('.mr-table .el-table__body tbody tr')]
  const firstRowSpans = rows[0] ? [...rows[0].querySelectorAll('td')].map((td) => td.getAttribute('rowspan') || '1') : []
  // 右侧固定区里「投料数量」那一列的文本(固定列是独立渲染的一张表)
  const fixedRight = [...document.querySelectorAll('.mr-table .el-table__fixed-right')]
  const fixedRows = fixedRight.length
    ? [...fixedRight[0].querySelectorAll('.el-table__fixed-body-wrapper tbody tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim())
    : []
  return {
    needHScroll: wrap ? wrap.scrollWidth > wrap.clientWidth + 2 : null,
    scrollW: wrap ? wrap.scrollWidth : 0,
    clientW: wrap ? wrap.clientWidth : 0,
    headers: heads,
    rowCount: rows.length,
    firstRowSpans,
    fixedRightRows: fixedRows.slice(0, 6),
    fixedRightCount: fixedRows.length,
    bodyText: rows[0] ? (rows[0].innerText || '').replace(/\s+/g, ' ').trim() : '',
  }
})
console.log(JSON.stringify(m, null, 2))

// 解除内部滚动拍全表
await page.evaluate(() => {
  const old = document.getElementById('shot-override')
  if (old) old.remove()
  const st = document.createElement('style')
  st.id = 'shot-override'
  st.textContent = `
    .mr-table.el-table { max-height: none !important; }
    .mr-table .el-table__body-wrapper,
    .mr-table .el-scrollbar__wrap { max-height: none !important; height: auto !important; }
    .mr-table .el-table__body { height: auto !important; }
    .mr-total, .mr-sum { white-space: nowrap !important; }
  `
  document.head.appendChild(st)
})
await page.waitForTimeout(1000)
const dataUrl = await page.evaluate(async () => {
  const mod = await import('/node_modules/.vite/deps/modern-screenshot.js')
  return mod.domToPng(document.querySelector('.mr-page'), { scale: 1.7, backgroundColor: '#f5f7fa' })
})
if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
  fs.writeFileSync(OUT + '/mix-record-real.png', buf)
  console.log('saved: ' + buf.length + ' bytes')
}
await page.evaluate(() => { const st = document.getElementById('shot-override'); if (st) st.remove() })
await task.finish({ keep: [] })
