import test from 'node:test'
import assert from 'node:assert/strict'
import XLSX from 'xlsx-js-style'
import { buildPaperWorkbook } from './paperExcelWorkbook.js'

function readBack(book) {
  const buffer = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })
  return XLSX.read(buffer, { cellStyles: true })
}

function cell(x, y, w, h, text, extra = {}) {
  return { x, y, w, h, text, border: true, ...extra }
}

test('纸面坐标允许 3px 偏差，合并标题和纵向表头且保留表格四周边框', () => {
  const book = buildPaperWorkbook([{ name: '纸面', cells: [
    cell(0, 0, 300, 52, '文件清单', { align: 'center', bold: true, fontSize: 24, background: 'rgb(225, 243, 255)' }),
    cell(0, 52, 100, 64, '资料', { color: '#777' }),
    cell(101, 53, 199, 30, '名称'),
    cell(103, 84, 197, 32, '尺寸'),
  ] }])
  const ws = book.Sheets.纸面
  assert.equal(ws['!ref'], 'A1:B3')
  assert.equal(ws.A1.s.alignment.horizontal, 'center')
  assert.equal(ws.A1.s.font.sz, 18)
  assert.equal(ws.A1.s.font.bold, true)
  assert.equal(ws.A2.s.font.color.rgb, '777777')
  assert.equal(ws.A1.s.border.right, undefined)
  assert.equal(ws.B1.s.border.right.style, 'thin')
  assert.equal(ws.A3.s.border.bottom.style, 'thin')
  const result = readBack(book).Sheets.纸面
  assert.deepEqual(result['!merges'].map(m => XLSX.utils.encode_range(m)).sort(), ['A1:B1', 'A2:A3'])
  assert.equal(result.A1.s.fgColor.rgb, 'E1F3FF')
  assert.equal(result.B3.v, '尺寸')
})

test('导出保留前导零、原始数字、文本中的等号及长正文，超高行拆开后合并', () => {
  const paragraph = '长文本\n'.repeat(100)
  const book = buildPaperWorkbook([{ name: '说明', cells: [
    cell(0, 0, 100, 30, '00123'), cell(100, 0, 100, 30, 0), cell(200, 0, 100, 30, '=A1'),
    cell(0, 30, 300, 60, paragraph), cell(0, 90, 300, 30, '签字'),
  ] }])
  const grid = book.Sheets.说明['!paperGrid']
  assert.equal(grid.y.at(-1), 120)
  const ws = readBack(book).Sheets.说明
  assert.equal(ws.A1.v, '00123')
  assert.equal(ws.B1.v, 0)
  assert.equal(ws.C1.f, undefined)
  assert.equal(ws.C1.v, '=A1')
  assert.equal(ws.A2.v, paragraph)
  assert.ok(ws['!rows'].length > 3)
  assert.equal(ws['!rows'].length, grid.y.length - 1)
  assert.ok(ws['!rows'].every(row => row.hpt <= 409))
  assert.equal(ws['A' + ws['!rows'].length].v, '签字')
})

test('悬浮小格与主格相交时保留文字，不生成重叠合并区，不修改输入', () => {
  const cells = [
    cell(0, 0, 240, 50, '主格'), cell(170, 0, 70, 50, '单位'),
    cell(170, 0, 70, 50, '签名'), cell(0, 50, 240, 50, '下一行'),
  ]
  const ws = readBack(buildPaperWorkbook([{ name: '说明', cells }])).Sheets.说明
  assert.equal(ws.A1.v, '主格')
  assert.equal(ws.B1.v, '单位\n签名')
  assert.equal(cells[1].text, '单位')
  assert.deepEqual(ws['!merges'].map(m => XLSX.utils.encode_range(m)), ['A2:B2'])
})

test('各页签独立命名，清除非法字符、截断并去重，图片区域计入工作表边界', () => {
  const pages = ['A/B', 'a:b', '长名称'.repeat(20), '长名称'.repeat(20)].map(name => ({
    name, cells: [cell(10, 0, 100, 30, '说明')], images: [{ x: 110, y: 30, w: 160, h: 150 }],
  }))
  const book = buildPaperWorkbook(pages)
  assert.deepEqual(book.Sheets['A-B']['!paperGrid'], { x: [10, 110, 270], y: [0, 30, 180] })
  const result = readBack(book)
  assert.deepEqual(result.SheetNames.slice(0, 2), ['A-B', 'a-b (2)'])
  assert.equal(new Set(result.SheetNames).size, 4)
  assert.ok(result.SheetNames.every(n => n.length <= 31))
})
