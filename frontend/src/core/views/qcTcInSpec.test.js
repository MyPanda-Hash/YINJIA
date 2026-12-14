/**
 * 不合格品处理单(来料)QC_TC_IN —— 表头「规格型号」(2026-12-08 用户口径:
 * 「来料部分新增规格型号,相关的来料检验记录表和对应的不合格品处理单都得加上这个规格」)。
 *
 * 钉死三件事:
 *   ① 纸面上确实有这一格(不是只加了库列);
 *   ② 它与「物料编码」同一行、紧跟「产品名称」;
 *   ③ 它并入左侧「申请单位」竖列(vcell 连续),竖排字不会因为多一行而多字/断字。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { qcSheetCfgs } from './docSheetConfigs.js'

const ROWS = qcSheetCfgs.QC_TC_IN.rows
const SPEC_IDX = ROWS.findIndex((r) => r.cells?.some((c) => c.key === '规格型号'))

test('QC_TC_IN 表头有「规格型号」一格', () => {
  assert.ok(SPEC_IDX >= 0, 'QC_TC_IN 纸面缺少「规格型号」格')
  const cell = ROWS[SPEC_IDX].cells.find((c) => c.key === '规格型号')
  assert.equal(cell.label, '规格型号')
  assert.equal(cell.labelW, 130, '与同行/相邻行的标签宽一致')
})

test('产品名称下方显示物料编码，规格型号占左侧两组宽度', () => {
  const row = ROWS[SPEC_IDX]
  assert.equal(row.kind, 'pairs')
  assert.deepEqual(row.cells.map(c => c.key), ['规格型号', '物料编码'])
  const [spec, code] = row.cells
  assert.equal(spec.flex, 2 * code.flex)
  assert.equal(code.label, '物料编码')
  assert.equal(code.labelW, spec.labelW)
  assert.equal(code.max, 100)
  const productIdx = ROWS.findIndex((r) => r.cells?.some((c) => c.key === '产品名称'))
  assert.equal(SPEC_IDX, productIdx + 1, '规格型号要挨着产品名称')
})

test('「规格型号」行并入左侧「申请单位」竖列(vcell 连续,不另起一格)', () => {
  const row = ROWS[SPEC_IDX]
  assert.equal(row.vcell, '', '空 vcell 表示并进上一段竖列(不是 undefined = 另起普通行)')
  // 整段 vcell 行必须连续;中间不能有没声明 vcell 的行打断
  const start = ROWS.findIndex((r) => r.vcell !== undefined)
  const end = ROWS.map((r) => r.vcell !== undefined).lastIndexOf(true)
  for (let i = start; i <= end; i++) {
    assert.notEqual(ROWS[i].vcell, undefined, `第 ${i} 行打断了 vcell 竖列`)
  }
})

test('纸面规格和物料编码使用已有译名', () => {
  const en = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')
  assert.match(en, /'规格型号':\s*'Specification'/)
  assert.match(en, /'物料编码':\s*'Material Code'/)
  const ja = readFileSync(new URL('../../i18n/locales/ja.js', import.meta.url), 'utf8')
  assert.match(ja, /'物料编码':\s*'資材コード'/)
})
