// round-19: 加宽虚拟画布(2000px)让 18 列全画出来 —— 上一张右侧被窗口宽度截掉,投料数量看不见
const fs = await import('node:fs')
const OUT = 'C:/Users/Lenovo/ego/mix-record-20261202'
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4000)
const rows = await page.evaluate(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length)
console.log('rows: ' + rows)
if (!rows) { console.log('ABORT'); await task.finish({ keep: [] }) }

await page.evaluate(() => {
  const old = document.getElementById('shot-override')
  if (old) old.remove()
  const st = document.createElement('style')
  st.id = 'shot-override'
  st.textContent = `
    /* 截图专用:解除表格内部滚动 + 把画布拉到 2000px,18 列一次全画出来 */
    .mr-page { width: 2000px !important; min-height: auto !important; }
    .mr-table.el-table { max-height: none !important; }
    .mr-table .el-table__body-wrapper,
    .mr-table .el-scrollbar__wrap { max-height: none !important; height: auto !important; overflow: visible !important; }
    .mr-table .el-table__body { height: auto !important; }
    .mr-toolbar, .mr-footer { box-sizing: border-box; }
  `
  document.head.appendChild(st)
})
await page.waitForTimeout(1000)
console.log('sizes: ' + JSON.stringify(await page.evaluate(() => {
  const t = document.querySelector('.mr-table')
  const p = document.querySelector('.mr-page')
  const wrap = document.querySelector('.mr-table .el-table__body-wrapper')
  return {
    pageW: Math.round(p.getBoundingClientRect().width),
    pageH: Math.round(p.getBoundingClientRect().height),
    tableW: Math.round(t.getBoundingClientRect().width),
    scrollW: wrap ? wrap.scrollWidth : 0,
    clientW: wrap ? wrap.clientWidth : 0,
    rowCount: document.querySelectorAll('.mr-table .el-table__body tbody tr').length,
  }
})))

const dataUrl = await page.evaluate(async () => {
  const mod = await import('/node_modules/.vite/deps/modern-screenshot.js')
  return mod.domToPng(document.querySelector('.mr-page'), { scale: 1.5, backgroundColor: '#f5f7fa' })
})
console.log('dataUrl length: ' + String(dataUrl || '').length)
if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
  fs.writeFileSync(OUT + '/mix-record-wide.png', buf)
  console.log('saved: ' + buf.length + ' bytes')
}
// 复位样式,别把用户窗口里的页面留在"宽画布"状态
await page.evaluate(() => { const st = document.getElementById('shot-override'); if (st) st.remove() })
await task.finish({ keep: [] })
