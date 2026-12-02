// round-20: 列宽压缩后按**真实窗口宽度**再拍一张(验证 18 列不再横向滚动),并拍一张宽画布全量表
const fs = await import('node:fs')
const OUT = 'C:/Users/Lenovo/ego/mix-record-20261202'
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4200)
console.log('rows: ' + await page.evaluate(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length))
console.log('横向滚动检查(真实窗口): ' + JSON.stringify(await page.evaluate(() => {
  const wrap = document.querySelector('.mr-table .el-table__body-wrapper')
  const tbl = document.querySelector('.mr-table')
  return {
    viewportW: innerWidth,
    tableW: Math.round(tbl.getBoundingClientRect().width),
    scrollW: wrap ? wrap.scrollWidth : 0,
    clientW: wrap ? wrap.clientWidth : 0,
    needHScroll: wrap ? wrap.scrollWidth > wrap.clientWidth + 2 : null,
  }
})))

const shot = async (name, opts) => {
  const dataUrl = await page.evaluate(async ({ scale, width }) => {
    const mod = await import('/node_modules/.vite/deps/modern-screenshot.js')
    const style = document.getElementById('shot-override')
    if (style) style.remove()
    if (width) {
      const st = document.createElement('style')
      st.id = 'shot-override'
      st.textContent = `
        .mr-page { width: ${width}px !important; min-height: auto !important; }
        .mr-table.el-table { max-height: none !important; }
        .mr-table .el-table__body-wrapper,
        .mr-table .el-scrollbar__wrap { max-height: none !important; height: auto !important; overflow: visible !important; }
        .mr-table .el-table__body { height: auto !important; }
        .mr-range { width: 248px !important; flex: none !important; }
        .mr-kw { width: 240px !important; }
        .mr-total, .mr-sum { white-space: nowrap !important; }
      `
      document.head.appendChild(st)
      await new Promise((r) => setTimeout(r, 700))
    }
    return mod.domToPng(document.querySelector('.mr-page'), { scale, backgroundColor: '#f5f7fa' })
  }, opts)
  if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
    fs.writeFileSync(`${OUT}/${name}.png`, buf)
    console.log(`${name}.png saved (${buf.length} bytes)`)
  } else console.log(name + ' FAILED')
}

// ① 真实窗口(1523px)原样拍:先解除表格内部滚动(让 18 行全在),不拉宽画布
await page.evaluate(() => {
  const st = document.createElement('style')
  st.id = 'shot-override'
  st.textContent = `
    .mr-table.el-table { max-height: none !important; }
    .mr-table .el-table__body-wrapper,
    .mr-table .el-scrollbar__wrap { max-height: none !important; height: auto !important; overflow: visible !important; }
    .mr-table .el-table__body { height: auto !important; }
  `
  document.head.appendChild(st)
})
await page.waitForTimeout(800)
await shot('mix-record-real', { scale: 1.6 })

// ② 宽画布(1720px):宽屏下的样子(文字列自动变宽)
await shot('mix-record-wide', { scale: 1.6, width: 1720 })
await page.evaluate(() => { const st = document.getElementById('shot-override'); if (st) st.remove() })
await task.finish({ keep: [] })
