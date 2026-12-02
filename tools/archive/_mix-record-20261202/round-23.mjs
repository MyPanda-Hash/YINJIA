// round-23: 最终列序复核(数量三兄弟紧跟物料)+ 两张定稿截图(真实窗口 / 宽屏)
const fs = await import('node:fs')
const OUT = 'C:/Users/Lenovo/ego/mix-record-20261202'
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4500)

const m = await page.evaluate(() => {
  const wrap = document.querySelector('.mr-table .el-table__body-wrapper')
  const ths = [...document.querySelectorAll('.mr-table .el-table__header-wrapper th')]
  const rows = [...document.querySelectorAll('.mr-table .el-table__body tbody tr')]
  const first = rows[0] ? [...rows[0].querySelectorAll('td')] : []
  return {
    headers: ths.map((th) => (th.innerText || '').trim()),
    rowCount: rows.length,
    // 第一行各格文本(能看到的前 15 列里必须有 投料数量 的值)
    firstRowCells: first.map((td) => (td.innerText || '').trim()),
    spans: first.map((td) => td.getAttribute('rowspan') || '1'),
    needHScroll: wrap ? wrap.scrollWidth > wrap.clientWidth + 2 : null,
    scrollW: wrap ? wrap.scrollWidth : 0,
    clientW: wrap ? wrap.clientWidth : 0,
  }
})
console.log(JSON.stringify(m, null, 2))

const shot = async (name, width) => {
  await page.evaluate((w) => {
    const old = document.getElementById('shot-override')
    if (old) old.remove()
    const st = document.createElement('style')
    st.id = 'shot-override'
    st.textContent = `
      ${w ? `.mr-page { width: ${w}px !important; min-height: auto !important; }` : ''}
      .mr-table.el-table { max-height: none !important; }
      .mr-table .el-table__body-wrapper,
      .mr-table .el-scrollbar__wrap { max-height: none !important; height: auto !important; }
      .mr-table .el-table__body { height: auto !important; }
      .mr-total, .mr-sum { white-space: nowrap !important; }
      .mr-range { width: 248px !important; flex: none !important; }
      .mr-kw { width: 240px !important; }
    `
    document.head.appendChild(st)
  }, width)
  await page.waitForTimeout(900)
  const dataUrl = await page.evaluate(async () => {
    const mod = await import('/node_modules/.vite/deps/modern-screenshot.js')
    return mod.domToPng(document.querySelector('.mr-page'), { scale: 1.7, backgroundColor: '#f5f7fa' })
  })
  if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
    fs.writeFileSync(`${OUT}/${name}.png`, buf)
    console.log(`${name}.png saved (${buf.length} bytes)`)
  } else console.log(name + ' FAILED')
}

await shot('mix-record-real', 0)       // 真实窗口
await shot('mix-record-wide', 1680)    // 1920 屏的样子(全 18 列)
await page.evaluate(() => { const st = document.getElementById('shot-override'); if (st) st.remove() })
await task.finish({ keep: [] })
