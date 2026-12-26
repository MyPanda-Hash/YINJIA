import test from 'node:test'
import assert from 'node:assert/strict'
import XLSX from 'xlsx-js-style'
import { sampleExtSheetCfg, sampleNdSheetCfg } from './docSheetConfigs.js'
import { sampleWorkbook } from './sampleExcel.js'

function readBack(cfg, head) {
  const book = sampleWorkbook(cfg, head, x => x)
  const bytes = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' })
  const wb = XLSX.read(bytes, { cellStyles: true })
  return wb.Sheets[wb.SheetNames[0]]
}

test('开发样品单按纸面导出多行、零值、附件和历史确认签名', () => {
  const text = '性能要求长文本'.repeat(30)
  const ws = readBack(sampleExtSheetCfg, {
    单据编号: '0001', 费用: 0, 附件: '图纸.pdf', 确认: '甲',
    detail: { items: [{ 样品数量: 0, 性能要求: text }, { 炭棒规格: '=A1', 样品数量: 2 }] },
  })
  assert.equal(ws['!ref'], 'A1:H7')
  assert.equal(ws.D2.v, '费用：\n0')
  assert.equal(ws.A3.v, '附件：图纸.pdf')
  assert.equal(ws.C5.v, 0)
  assert.equal(ws.G5.v, text)
  assert.ok(ws['!rows'][4].hpt > ws['!rows'][5].hpt)
  assert.equal(ws.B6.v, '=A1')
  assert.equal(ws.B6.f, undefined)
  assert.equal(ws.F7.v, '确认：甲')
})

test('非开发样品单七列对齐，保留产品编码前导零，不带开发单附件和确认格', () => {
  const ws = readBack(sampleNdSheetCfg, { 确认: '旧值', detail: { items: [{ 产品编码: '0012' }] } })
  assert.equal(ws['!ref'], 'A1:G5')
  assert.equal(ws.A3.v, '产品编码')
  assert.equal(ws.A4.v, '0012')
  assert.equal(ws.B5.v, '审核：')
  assert.ok(ws['!merges'].every(m => m.e.c <= 6))
})
