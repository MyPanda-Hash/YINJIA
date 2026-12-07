/**
 * 不合格品处理单(来料)QC_TC_IN —— 表头「规格型号」(2026-12-08 用户口径:
 * 「来料部分新增规格型号,相关的来料检验记录表和对应的不合格品处理单都得加上这个规格」)。
 *
 * 钉死三件事:
 *   ① 纸面上确实有这一格(不是只加了库列);
 *   ② 它单独占一整行、紧跟「产品名称」(规格常是长串,挤半行会被截断);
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

test('「规格型号」单独整宽一行,紧跟在「产品名称」之后', () => {
  const row = ROWS[SPEC_IDX]
  assert.equal(row.kind, 'pairs')
  assert.equal(row.cells.length, 1, '整宽一行(单格),不要挤进三格行')
  assert.equal(row.cells[0].flex, 1, '值区撑满整行')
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

test('纸面配置里的「规格型号」标签有英文译名(切 en 不显示中文)', () => {
  const en = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')
  assert.match(en, /'规格型号':\s*'Specification'/)
})
