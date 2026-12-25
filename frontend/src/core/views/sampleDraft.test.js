import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draftError, followSavedNumber, stripBlankSampleRows } from './sampleDraft.js'

test('姓名缺失时翻译固定提示，已生成的样品单号保持原值', () => {
  const tt = text => 'translated ' + text
  const missing = '请先维护用户真实姓名，再生成样品单号'
  assert.equal(draftError(missing, tt), tt(missing))
  assert.equal(draftError('ZL2026122401', tt), 'ZL2026122401')
})

for (const panel of ['RD_SAMPLE_EXT', 'RD_SAMPLE_ND']) {
  test(panel + ' 只剔除未写样品内容的新行，保留半行草稿、数量 0 和已有行', () => {
    const rows = [{ 申请人: '甲', 单据编号: '旧', 背景: ' ' }, { 产品整体规格: '样品一' },
      { 样品数量: 0 }, { 产品编码: '样品二' }, { id: 1, 背景: '' }]
    const detail = { items: rows, other: ['保留'] }
    assert.deepEqual(stripBlankSampleRows(panel, detail), { items: rows.slice(1), other: ['保留'] })
    assert.equal(detail.items.length, 5)
    assert.equal(stripBlankSampleRows('RD_APPROVAL', detail), detail)
  })
}
test('改号后跟随服务端编号，深链筛选同步，未筛选时不引入新条件', () => {
  const condition = { _docNo: '原单号', _archFrom: '2026-12-01' }
  assert.equal(followSavedNumber('原单号', { 编号: '新单号' }, condition), '新单号')
  assert.deepEqual(condition, { _docNo: '新单号', _archFrom: '2026-12-01' })
  const all = {}
  assert.equal(followSavedNumber('原单号', { 编号: '新单号' }, all), '新单号')
  assert.deepEqual(all, {})
  assert.equal(followSavedNumber('原单号', { 编号: '原单号' }, all), null)
  assert.equal(followSavedNumber('原单号', {}, all), null)
})
