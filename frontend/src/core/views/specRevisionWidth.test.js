import test from 'node:test'
import assert from 'node:assert/strict'
import { recordSheetConfigs } from './recordSheetConfigs.js'

/**
 * 2026-12-08 用户口径：「规格书的修订记录没有像其他的修订记录一样铺满 A4 纸内容」，
 *   补充「是要有对应的表格写进去不需要一个一个新增，那样子也好看」。
 *   ⇒ ① 列宽合计必须等于本页纸宽（794 = 210mm@96dpi），否则右边永远空一条；
 *     ② 必须预铺固定行（blankRows）+ 隐藏逐行新增（fixedRows）。
 */
const spec = recordSheetConfigs.RD_SPEC_DOC
const rev = (spec.dataTables || []).find((t) => t.filterVal === '修订记录')

test('规格书修订记录：列宽合计 = 纸宽 794（不铺满就会被看出右边空一条）', () => {
  assert.ok(rev, '缺规格书「修订记录」表')
  const grid = (spec.grid || []).reduce((a, b) => a + b, 0)
  const sum = rev.cols.filter((c) => !c.hiddenCol).reduce((a, c) => a + (c.w || 0), 0)
  assert.equal(sum, grid, `列宽合计 ${sum} 应等于纸宽 ${grid}`)
})

test('规格书修订记录：固定表格直接填（预铺行 + 隐藏逐行新增）', () => {
  assert.equal(rev.blankRows, 18, '要预铺 18 行空行（A4 高可容纳）')
  assert.equal(rev.fixedRows, true, '要隐藏 ＋/× 与「新增数据记录行」')
  assert.equal(rev.filterKey, '表区', '行按 [表区]=修订记录 分块')
})

test('改动不外溢：其余修订记录页仍是各自的列宽口径', () => {
  for (const code of ['RD_MOLD_PROC', 'RD_ASM_PROC']) {
    const dt = (recordSheetConfigs[code].dataTables || []).find((t) => t.filterVal === '修订记录')
    assert.ok(dt, code + ' 的修订记录表不该被删')
    assert.equal(dt.blankRows, 18, code + ' 的预铺行数应保持 18')
  }
})
