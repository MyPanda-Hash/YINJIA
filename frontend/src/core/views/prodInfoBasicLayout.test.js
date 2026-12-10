import test from 'node:test'
import assert from 'node:assert/strict'
import { recordSheetConfigs } from './recordSheetConfigs.js'

/**
 * 2026-12-10 用户口径：「产品信息表的立项名称和客户名称中间加一个产品名称，排版就向下对齐」，
 *   并选定版式：产品编号|产品名称 成对、客户名称|客户料号 成对、产品形态|应用场景 成对。
 * 这条守卫钉住「一、产品基本信息」区的行顺序与配对，防以后被人改回去或插出重复格。
 */
const sec = (recordSheetConfigs.RD_PROD_INFO.sections || []).find((s) => s.bar === '一、产品基本信息')
const rowsOfKeys = () => (sec.rows || []).map((r) => (r.pairs || []).map((p) => p.key))

test('① 行顺序 = 立项编号/立项名称 → 产品编号/产品名称 → 客户名称/客户料号 → 产品管控等级/产品功能类别 → 产品形态/应用场景', () => {
  assert.deepEqual(rowsOfKeys(), [
    ['立项编号', '立项名称'],
    ['产品编号', '产品名称'],
    ['客户名称', '客户料号'],
    ['产品管控等级', '产品功能类别'],
    ['产品形态', '应用场景'],
  ])
})

test('② 同一区内不许出现重复数据键（重复会把同一格渲染两遍）', () => {
  const keys = rowsOfKeys().flat()
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i)
  assert.deepEqual(dup, [], '重复键：' + dup.join('、'))
})

test('③ 产品名称必须在这一区、且是可编辑的普通文本格（它不是下拉/只读）', () => {
  const cell = (sec.rows || []).flatMap((r) => r.pairs || []).find((p) => p.key === '产品名称')
  assert.ok(cell, '缺「产品名称」格')
  assert.equal(cell.type || 'text', 'text', '产品名称应是文本格')
  assert.ok(!cell.ro, '产品名称不能是只读')
})

test('④ 应用场景仍是标准库下拉（并排后 type 不能丢，否则标准库维护入口消失）', () => {
  const cell = (sec.rows || []).flatMap((r) => r.pairs || []).find((p) => p.key === '应用场景')
  assert.equal(cell.type, 'select')
})
