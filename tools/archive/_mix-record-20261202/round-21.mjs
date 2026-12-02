// round-21: 列宽再压后的**真实窗口**复核(18 列必须一屏放得下、投料数量/差异/物料批次都在视野里)
const fs = await import('node:fs')
const OUT = 'C:/Users/Lenovo/ego/mix-record-20261202'
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4200)
const metrics = await page.evaluate(() => {
  const wrap = document.querySelector('.mr-table .el-table__body-wrapper')
  const inner = document.querySelector('.mr-table .el-table__body table')
  const ths = [...document.querySelectorAll('.mr-table .el-table__header-wrapper th')]
  return {
    viewportW: innerWidth,
    rows: document.querySelectorAll('.mr-table .el-table__body tbody tr').length,
    colCount: ths.length,
    tableW: inner ? Math.round(inner.getBoundingClientRect().width) : 0,
    wrapW: wrap ? wrap.clientWidth : 0,
    needHScroll: wrap ? wrap.scrollWidth > wrap.clientWidth + 2 : null,
    lastColVisible: ths.length ? (ths[ths.length - 1].innerText || '').trim() : '',
  }
})
console.log('真实窗口: ' + JSON.stringify(metrics, null, 2))

// 截图前解除表格内部滚动(让 18 行全画出来),不动宽度
await page.evaluate(() => {
  const old = document.getElementById('shot-override')
  if (old) old.remove()
  const st = document.createElement('style')
  st.id = 'shot-override'
  st.textContent = `
    .mr-table.el-table { max-height: none !important; }
    .mr-table .el-table__body-wrapper,
    .mr-table .el-scrollbar__wrap { max-height: none !important; height: auto !important; overflow: hidden !important; }
    .mr-table .el-table__body { height: auto !important; }
    .mr-total, .mr-sum { white-space: nowrap !important; }
  `
  document.head.appendChild(st)
})
await page.waitForTimeout(900)

const dataUrl = await page.evaluate(async () => {
  const mod = await import('/node_modules/.vite/deps/modern-screenshot.js')
  return mod.domToPng(document.querySelector('.mr-page'), { scale: 1.7, backgroundColor: '#f5f7fa' })
})
if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
  fs.writeFileSync(OUT + '/mix-record-real.png', buf)
  console.log('saved real: ' + buf.length + ' bytes')
}
await page.evaluate(() => { const st = document.getElementById('shot-override'); if (st) st.remove() })
await task.finish({ keep: [] })
