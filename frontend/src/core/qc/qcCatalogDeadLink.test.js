/**
 * 挂靠单据已作废(2026-12-11)的护栏:
 *
 * 用户口径:「检验数据记录的话需要能够实现存在提示，说明是什么原因」。
 * 现场(IJ-2026-12-0003)症状:检验单被删后,目录行「完成检验」永远报"尚未审批(当前:已作废)",
 * 删除记录又被守卫拒绝 —— 死行。本轮口径:
 *   ① 两张单据**互不连坐**(都保留,可分别删);
 *   ② 目录行**保留**,由后端 deadLinks 接口给出"哪张单、何时、谁作废的";
 *   ③ 「完成检验」先弹原因;「删除记录」放行(后端守卫同步放宽);
 *   ④ 检验报告纸面常驻"关联来料检验单已作废"提示。
 *
 * 这里钉:纯逻辑 + 两个纸面的接线 + 英文译名(切英语不回落中文)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  DEAD_TAG,
  deadOf,
  deadReasonOf,
  hasDeadSide,
  indexDeadLinks,
} from './qcCatalogDeadLinks.js'

const here = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const SHEET = here('../views/QcCatalogSheet.vue')
const REC_SHEET = here('../views/QcInspRecSheet.vue')
const API = here('./qcCatalogApi.js')
const EN = here('../../i18n/locales/en.js')

const ROWS = [
  { id: 85, 检验单号: 'IJ-2026-12-0003', 检验单作废: true, 检验数据记录单号: 'JYSJ-2026-12-0003', 记录作废: false, 提示: '检验单 IJ-2026-12-0003 已于 2026-12-03 13:45:00 被 JXG 作废(删除单据)' },
  { id: '86', 检验单号: 'IJ-2026-12-0003', 检验单作废: true, 检验数据记录单号: 'JYSJ-2026-12-0004', 记录作废: true, 提示: '两张都作废' },
]

test('indexDeadLinks / deadOf:数字与字符串行 id 都能命中(JSON 与 SQL int 两种来源)', () => {
  const map = indexDeadLinks(ROWS)
  assert.equal(map.size, 2)
  assert.equal(deadOf(map, { id: 85 })?.检验数据记录单号, 'JYSJ-2026-12-0003')
  assert.equal(deadOf(map, { id: '86' })?.检验数据记录单号, 'JYSJ-2026-12-0004')
  assert.equal(deadOf(map, { id: 999 }), null)
  assert.equal(deadOf(map, null), null)
  assert.equal(deadOf(null, { id: 85 }), null)
})

test('indexDeadLinks:脏数据(非数组/缺 id/空项)不抛错', () => {
  assert.equal(indexDeadLinks(null).size, 0)
  assert.equal(indexDeadLinks([null, {}, { id: null }]).size, 0)
})

test('hasDeadSide / deadReasonOf:死链判定与原因原文', () => {
  assert.equal(hasDeadSide(ROWS[0]), true)
  assert.equal(hasDeadSide(ROWS[1]), true)
  assert.equal(hasDeadSide(null), false)
  assert.match(deadReasonOf(ROWS[0]), /IJ-2026-12-0003/)
  assert.equal(deadReasonOf(null), '')
  // 死链标签是数据键(中文),显示层再过 tt
  assert.equal(DEAD_TAG, '已作废')
})

test('取数接口:只读、路径与参数正确、失败降级为空(不能把纸面搞挂)', () => {
  assert.match(API, /request\.get\('\/px\/qc\/catalog\/deadLinks',\s*\{ params: \{ docNo: no \} \}\)/)
  assert.match(API, /request\.get\('\/px\/qc\/docStatus',\s*\{ params: \{ panel: p, no: n \} \}\)/)
  // 两个函数都 try/catch 降级
  assert.equal((API.match(/catch\s*\{/g) || []).length >= 2, true)
})

test('目录纸面接线:红标 + 常驻原因 + 完成先弹原因 + 完成按钮置灰 + 删除提示区分', () => {
  assert.match(SHEET, /fetchCatalogDeadLinks/)
  assert.match(SHEET, /indexDeadLinks/)
  assert.match(SHEET, /class="cs-dead-tag"/)
  assert.match(SHEET, /挂靠单据已作废，无法完成/)
  assert.match(SHEET, /if \(deadOfRow\(row\)\) return showDeadReason\(row\)/)
  assert.match(SHEET, /!!deadOfRow\(row\)/, '完成按钮的 disabled/title 必须包含死链判定')
  assert.match(SHEET, /删除本目录记录不会影响已保留的检验单\/检验数据记录/)
  assert.match(SHEET, /csd-dead-warn/, '详情弹窗也要带原因')
  // 行上不能只靠 hover:必须有可见的常驻红字
  assert.match(SHEET, /class="cs-dead-note"/)
})

test('两个目录的检验单和记录各按自己的已审核布尔值变蓝(未审核默认色)，作废侧优先显示红标', () => {
  assert.ok(SHEET.includes("INSP_APPROVED: '检验单已审核'"))
  assert.ok(SHEET.includes("REC_APPROVED: '检验数据记录已审核'"))
  assert.match(SHEET, /row\[K\.INSP_APPROVED\] === true && !isDeadInsp\(row\).*{{ inspectionLabel\(row\) }}/)
  assert.match(SHEET, /row\[K\.REC_APPROVED\] === true && !isDeadRec\(row\).*{{ row\[K\.REC\] }}/)
  assert.match(SHEET, /\.cs-no-text\.is-approved\s*\{\s*color: #1f5fa8;/)
})

test('检验报告纸面:关联检验单已作废 → 常驻提示条(记录保留)', () => {
  assert.match(REC_SHEET, /fetchQcDocStatus\('QC_INSP', no\)/)
  assert.match(REC_SHEET, /class="qr-dead-note no-print"/)
  assert.match(REC_SHEET, /本记录保留，不影响查看\/打印；该批在待检验目录中无法完成检验。/)
  // 只作用于来料变体:自制没有这条链
  assert.match(REC_SHEET, /if \(self \|\| !no\) return/)
})

test('英文译名在(en.js 硬要求)', () => {
  for (const key of [
    '挂靠单据已作废，无法完成',
    '挂靠的检验单或检验数据记录已作废，本行无法完成检验',
    '该行无法完成检验',
    '知道了',
    '该行挂靠的单据已作废，删除本目录记录不会影响已保留的检验单/检验数据记录。确定删除吗？',
    '关联的来料检验单已作废',
    '本记录保留，不影响查看/打印；该批在待检验目录中无法完成检验。',
  ]) {
    assert.match(EN, new RegExp(`'${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*'[^']+'`), `en.js 缺「${key}」`)
  }
})
