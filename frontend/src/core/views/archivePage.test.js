import test from 'node:test'
import assert from 'node:assert/strict'
import { archivePage } from './archivePage.js'

const records = n => Array.from({ length: n }, (_, i) => ({ id: i + 1 }))

test('纯表格档案空表仍能调整页容量，五个占位行不算记录', () => {
  const blanks = Array.from({ length: 5 }, () => ({ _placeholder: true }))
  assert.deepEqual(archivePage(blanks, 1, 50, true),
    { total: 0, page: 1, offset: 0, visible: true, rows: blanks })
  for (const n of [1, 10]) assert.equal(archivePage(records(n), 1, 50, true).visible, true)
})

test('其他档案仍按最小页容量控制分页栏', () => {
  assert.equal(archivePage(records(10), 1, 50, false).visible, false)
  assert.equal(archivePage(records(11), 1, 50, false).visible, true)
})

test('翻页只切换显示行，序号连续，跨页编辑仍写入相同的档案行', () => {
  const all = records(51)
  const next = archivePage(all, 2, 50, true)
  assert.equal(next.total, 51)
  assert.equal(next.offset, 50)
  assert.deepEqual(next.rows, [{ id: 51 }])
  next.rows[0].备注 = '修改'
  assert.equal(all[50].备注, '修改')
  assert.equal(archivePage(all, 1, 50, true).rows.length, 50)
  assert.equal(archivePage(all, 6, 10, true).rows[0].备注, '修改')
})

test('筛选后原页越界时显示最后可用页，清空后回到第一页', () => {
  const page = archivePage(records(12), 6, 10, true)
  assert.equal(page.page, 2)
  assert.equal(page.offset, 10)
  assert.deepEqual(page.rows.map(row => row.id), [11, 12])
  assert.equal(archivePage([], 6, 10, true).page, 1)
})
