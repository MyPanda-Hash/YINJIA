const task = await taskSpace('wo-bom-sheet-20261211')
const log = (...a) => console.log(...a)
const fs = await import('node:fs/promises')

const mod = await import('file:///D:/workspace/yinjia/frontend/src/business/woBomSheet.js')

const longRows = []
for (let i = 1; i <= 80; i++) {
  longRows.push({
    行序: String(i), 物料编号: 'YJ-KG-' + (1000 + i), 物料名称: '长名称测试原料' + i + '(验证续页不丢行)',
    规格型号: '80*35*184-长规格-' + i, 单位: 'kg', 添加比例: (i / 3).toFixed(2) + '%',
    标准用量: '0.' + (100000 + i), 应配量: (i * 1.2345).toFixed(4),
  })
}
const longSheet = {
  版式: 'A4_TABLE', 标题: '混料物料表',
  抬头: [
    { 标签: '工单号', 值: 'GD-2026-10-0229' }, { 标签: '行号', 值: '1' },
    { 标签: '成品', 值: 'C-95-43 1217项目/后置副龙头芯' }, { 标签: '半成品需求基数', 值: '24' },
  ],
  续页: { 左: 'GD-2026-10-0229 #1', 右: 'C-95-43 1217项目/后置副龙头芯 C-95-43**TB' },
  列: [
    { 标题: '行序', 键: '行序', 宽: 5, 对齐: 'center' },
    { 标题: '原料编码', 键: '物料编号', 宽: 13, 对齐: 'left' },
    { 标题: '原料名称', 键: '物料名称', 宽: 19, 对齐: 'left' },
    { 标题: '规格型号', 键: '规格型号', 宽: 16, 对齐: 'left' },
    { 标题: '单位', 键: '单位', 宽: 6, 对齐: 'center' },
    { 标题: '添加比例', 键: '添加比例', 宽: 9, 对齐: 'center' },
    { 标题: '单支标准用量', 键: '标准用量', 宽: 11, 对齐: 'right' },
    { 标题: '本工单应配量', 键: '应配量', 宽: 11, 对齐: 'right' },
  ],
}
const html = mod.sheetHtml(longSheet, longRows)

const p2 = await task.newPage()
await p2.goto('about:blank', { timeout: 30000 })
await p2.evaluate((h) => {
  document.open()
  document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>' + h + '</body></html>')
  document.close()
}, html)
await p2.waitForTimeout(700)

// 量一下:表格宽度 / 身份行单元格宽度 / 右段文字右缘 —— 三者该基本相等
const geo = await p2.evaluate(() => {
  const table = document.querySelector('table.wbs-tb')
  const cap = document.querySelector('tr.wbs-cap td')
  const capRow = document.querySelector('.wbs-cap-row')
  const right = document.querySelector('tr.wbs-cap .r')
  const r = (el) => (el ? el.getBoundingClientRect() : null)
  return {
    table: r(table),
    capTd: r(cap),
    capRow: r(capRow),
    right: r(right),
  }
})
log('几何:', JSON.stringify({
  tableW: geo.table && Math.round(geo.table.width),
  capTdW: geo.capTd && Math.round(geo.capTd.width),
  capRowW: geo.capRow && Math.round(geo.capRow.width),
  rightRight: geo.right && Math.round(geo.right.right),
  tableRight: geo.table && Math.round(geo.table.right),
}))

const res = await p2.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
const buf = Buffer.from(res.data, 'base64')
await fs.writeFile('C:/Users/vigna/ego/wo-bom-sheet-20261211/print-long-80-v2.pdf', buf)
const t = buf.toString('latin1')
log('80 行 PDF(v2):', JSON.stringify({ bytes: buf.length, pages: (t.match(/\/Type\s*\/Page[^s]/g) || []).length }))

await p2.close()
task.finish({ keep: [] })
