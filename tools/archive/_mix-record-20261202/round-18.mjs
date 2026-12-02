// round-18: 页面没窗口表面可截(captureScreenshot 超时)⇒ 改用**页面内 DOM→PNG**(modern-screenshot)
// 先把 el-table 的内部滚动高度解除,让 18 个物料行一次全画出来
const fs = await import('node:fs')
const OUT = 'C:/Users/Lenovo/ego/mix-record-20261202'
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

// 保证还在混料记录页并且有数据(round-17 已经把账套切到 YJ_TEST)
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4000)
const rows = await page.evaluate(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length)
console.log('rows: ' + rows)
if (!rows) { console.log('ABORT: 没有数据'); await task.finish({ keep: [] }) }

// 解除表格内部滚动,让全部行进入渲染
await page.evaluate(() => {
  if (!document.getElementById('shot-override')) {
    const st = document.createElement('style')
    st.id = 'shot-override'
    st.textContent = `
      .mr-table.el-table { max-height: none !important; }
      .mr-table .el-table__body-wrapper { max-height: none !important; height: auto !important; overflow: visible !important; }
      .mr-table .el-table__body { height: auto !important; }
      .mr-table .el-scrollbar__wrap { max-height: none !important; overflow: visible !important; height: auto !important; }
      .mr-page { min-height: auto !important; }
    `
    document.head.appendChild(st)
  }
})
await page.waitForTimeout(900)
console.log('sizes: ' + JSON.stringify(await page.evaluate(() => {
  const t = document.querySelector('.mr-table')
  const p = document.querySelector('.mr-page')
  return { tableH: t ? t.getBoundingClientRect().height : 0, pageH: p ? p.getBoundingClientRect().height : 0, pageW: p ? p.getBoundingClientRect().width : 0 }
})))

// DOM → PNG(dataURL)
const dataUrl = await page.evaluate(async () => {
  const mod = await import('/node_modules/.vite/deps/modern-screenshot.js')
  const node = document.querySelector('.mr-page')
  const data = await mod.domToPng(node, { scale: 2, backgroundColor: '#f5f7fa' })
  return data
})
console.log('dataUrl length: ' + String(dataUrl || '').length)
if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
  fs.writeFileSync(OUT + '/mix-record-full.png', buf)
  console.log('saved: ' + OUT + '/mix-record-full.png (' + buf.length + ' bytes)')
}
await task.finish({ keep: [] })
