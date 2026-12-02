/**
 * docSheetDefaults1202.test.js —— G7「编制日期自动带入」+ G11「样品单编号显示不全」守卫(2026-12-02)
 *
 * G7 用户口径:「项目实施计划的右下角的编制日期改为自动带入填写单据的日期，现在没有自动带入」。
 *   落地方案(用户选定,零迁移):rd_plan.编制日期 是历史遗留列、**没登记 yj_field**,
 *   所以纸面兜底显示本单「单据日期」,且兜底态必须只读(能改=改了不落库)。
 * G11 用户口径:「外部开发/非开发样品申请单的样品单据号在编写状态下显示不全,这个填写框盖住了」。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { planSheetCfg, sampleExtSheetCfg, sampleNdSheetCfg } from './docSheetConfigs.js'

const docSheetSrc = readFileSync(fileURLToPath(new URL('./DocSheet.vue', import.meta.url)), 'utf8')
const cfgSrc = readFileSync(fileURLToPath(new URL('./docSheetConfigs.js', import.meta.url)), 'utf8')

const spanSum = (info) => info.reduce((n, f) => n + (f.span || 1), 0)

test('G7：实施计划第 8 行「编制日期」带 fallbackKey=单据日期', () => {
  const row = planSheetCfg.rows.find((r) => r.second)
  assert.ok(row, '第 8 行要有 second 字段')
  assert.equal(row.second.label, '编制日期')
  assert.equal(row.second.fallbackKey, '单据日期', '兜底键必须是本单单据日期')
})

test('G7：DocSheet 统一按 head[key] || head[fallbackKey] 解析，且兜底态不出输入框', () => {
  assert.match(docSheetSrc, /function secondText\(second\)/, '要有 secondText')
  assert.match(docSheetSrc, /function secondFromFallback\(second\)/, '要有 secondFromFallback')
  assert.match(docSheetSrc, /props\.head\?\.\[second\.fallbackKey\]/, '兜底取值要读 fallbackKey')
  // 两条可编辑分支都必须排除兜底态
  assert.match(docSheetSrc, /v-if="editable && !signLocked\(row\.second\) && !secondFromFallback\(row\.second\) && row\.second\.kind === 'date'"/)
  assert.match(docSheetSrc, /v-else-if="editable && !signLocked\(row\.second\) && !secondFromFallback\(row\.second\)"/)
  // 只读分支用的是解析后的值
  assert.match(docSheetSrc, /:text="secondText\(row\.second\)"/)
  // 模板里不许硬编码单据日期这四个字(必须走配置的 fallbackKey)
  assert.ok(!/head\['单据日期'\]/.test(docSheetSrc), '模板不得写死兜底字段名')
})

test('G11：非开发样品单 info 跨列合计 = 表体列数(7)', () => {
  assert.equal(sampleNdSheetCfg.grid.cols.length, 7, 'ND 表体 7 列')
  assert.equal(spanSum(sampleNdSheetCfg.info), 7, 'ND 信息条跨列合计必须等于 7，否则与表头竖线错位')
  const no = sampleNdSheetCfg.info.find((f) => f.key === '单据编号')
  assert.ok(no, '信息条要有样品单编号')
  assert.equal(no.span, 2, '单号占 2 列(440px)才放得下 20 位单号')
  assert.equal(no.kind, 'docno')
})

test('G11：ND 仍是 1188 纸宽，且日期所在列 ≥170px', () => {
  const cols = sampleNdSheetCfg.grid.cols
  assert.equal(cols.reduce((n, c) => n + c.w, 0), 1188, '纸宽必须还是 1188')
  const w = Object.fromEntries(cols.map((c) => [c.key, c.w]))
  // 信息条里「下单日期」落在「背景」列、「期望交期」落在「配方及工艺要求」列
  assert.ok(w['背景'] >= 170, '下单日期所在列要 >=170px')
  assert.ok(w['配方及工艺要求'] >= 170, '期望交期所在列要 >=170px')
})

test('G11：开发样品单信息条不变(单号仍占 1 列、合计 8)', () => {
  assert.equal(spanSum(sampleExtSheetCfg.info), 8)
  assert.equal(sampleExtSheetCfg.info.find((f) => f.key === '单据编号').span, 1)
})

test('G11：信息条内的单号输入框要放满格宽、不吃右上角的 130px', () => {
  assert.match(docSheetSrc, /\.sg-info-row \.as-docno-input \{[\s\S]{0,80}width: 100%/, '要有信息条内的宽度覆盖')
  assert.match(docSheetSrc, /\.sg-info-row \.as-docno-input :deep\(\.el-input__inner\) \{[\s\S]{0,60}white-space: nowrap/, '单号要单行不换行')
})
