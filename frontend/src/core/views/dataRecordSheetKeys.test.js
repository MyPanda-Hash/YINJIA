/**
 * dataRecordSheetKeys.test.js — 功能性滤效(RD_FILTER_EFF)纸面硬编码数据键必须都能在 yj_field 里找到
 *
 * 【为什么要有这条】DataRecordSheet.vue 是手写纸面,格子直接绑定 head['数据结论'] / row['冲水时间']。
 * 数据键不在 yj_field(label) 里时:保存会被 ButtonService.labelsToCols 静默丢弃、读取不会被
 * QueryService.selectCols 取回 —— 界面能填、能点保存,重开空白。
 * 2026-12-22 客户报「4.数据结论」保存不上就是这一类:纸面加了区块、DB 也有物理列,唯独 yj_field 没登记。
 *
 * 基线 = rdPanelLabels.fixture.json(gen-config-key-fixture.cjs 从活库导出;改过字段后必须重跑)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordBasicRows } from '../sheet/recordBasics.js'

const SRC = readFileSync(new URL('./DataRecordSheet.vue', import.meta.url), 'utf8')
const FIXTURE = JSON.parse(readFileSync(new URL('./rdPanelLabels.fixture.json', import.meta.url), 'utf8'))
const LABELS = new Set(FIXTURE.RD_FILTER_EFF?.labels || [])

function keysOf(re) {
  const out = new Set()
  for (const m of SRC.matchAll(re)) out.add(m[1])
  return [...out]
}

const HEAD_KEYS = keysOf(/head\['([^']+)'\]/g)
const ROW_KEYS = keysOf(/row\['([^']+)'\]/g)
const DT_LITERAL_KEYS = [
  ...keysOf(/dtHidden\('([^']+)'\)/g),
  ...keysOf(/dtLabel\('([^']+)'/g),
  ...keysOf(/combo\(row,\s*'([^']+)',\s*'[^']+'\)/g),
  ...keysOf(/combo\(row,\s*'[^']+',\s*'([^']+)'\)/g),
]

test('功能性滤效:硬编码纸面键(抬头/明细)都必须有 yj_field 登记,否则保存静默丢值', () => {
  assert.ok(HEAD_KEYS.includes('数据结论'), '纸面 4.数据结论 的绑定键丢了')
  assert.ok(ROW_KEYS.length > 0, '没能从纸面模板里解析出明细数据键')
  const missing = [...new Set([...HEAD_KEYS, ...ROW_KEYS, ...DT_LITERAL_KEYS])]
    .filter((k) => !LABELS.has(k))
  assert.deepEqual(missing, [], `这些键在 RD_FILTER_EFF 的 yj_field.label 里找不到(会取不到值/保存丢弃): ${missing.join('、')}`)
})

test('8 张数据记录表的「1.基本信息」字段键也必须都登记在 yj_field', () => {
  const panels = ['RD_FILTER_EFF', 'RD_ALKALINE', 'RD_ANTIBACT', 'RD_MINERAL',
    'RD_SCALE', 'RD_RO_PROTECT', 'RD_SOAK', 'RD_DROP_PREC']
  const missing = []
  for (const panel of panels) {
    const labels = new Set(FIXTURE[panel]?.labels || [])
    for (const row of recordBasicRows(panel)) {
      const keys = row.sample ? Array.from({ length: 6 }, (_, i) => row.key + (i + 1)) : [row.key]
      for (const key of keys) if (!labels.has(key)) missing.push(`${panel}.${key}`)
    }
  }
  assert.deepEqual(missing, [], `基本信息字段在 yj_field.label 里找不到(保存会静默丢值): ${missing.join('、')}`)
})
