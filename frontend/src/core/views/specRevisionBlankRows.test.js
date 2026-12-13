/**
 * 规格书「修订记录」默认 18 行（2026-12-10 用户口径：「这个修订记录默认增加18列」）。
 *
 * 三条口径，缺一条就不成立：
 *   ① 配置层：RD_SPEC_DOC 的修订记录表必须有 blankRows: 18 + fixedRows: true；
 *   ② 可编辑态：由 blankRows watch 真铺 18 行（写进明细、保存落库）；
 *   ③ 只读态（提交/归档后整页转只读）：模板按 dt.blankRows 补**空行**，
 *      不能再只印一行「—」—— 打印出来要像 A4 那张固定行数的空表。
 *      补的行只能是显示层，**不许**写 head.detail（否则会凭空存 18 行脏数据）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordSheetConfigs } from './recordSheetConfigs.js'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const panels = read('./RecordSheetPanels.vue')
const tpl = panels.slice(0, panels.indexOf('<script'))

const SPEC = recordSheetConfigs.RD_SPEC_DOC

test('① 规格书修订记录：blankRows=18 且 fixedRows（不加行不删行）', () => {
  const dt = (SPEC.dataTables || []).find((t) => t.filterVal === '修订记录')
  assert.ok(dt, '规格书必须有「修订记录」表')
  assert.equal(dt.blankRows, 18, '修订记录默认 18 行')
  assert.equal(dt.fixedRows, true, '固定行数：隐藏 ＋/× 与「新增数据记录行」')
})

test('② 只读态按 blankRows 补空行（模板里必须有 filler 行，且不再只出「—」）', () => {
  assert.match(tpl, /v-for="\(_, bi\) in blankFillerRows\(dt\)"/, '模板要遍历 blankFillerRows')
  assert.match(tpl, /v-if="!rowsOf\(dt\)\.length && !blankFillerRows\(dt\)\.length"/,
    '「—」空表占位只在这张表既不铺行也不补空行时才出')
})

test('③ 补空行是纯显示：不写 head.detail、不参与保存', () => {
  const fn = panels.slice(panels.indexOf('function blankFillerRows'), panels.indexOf('function blankFillerCell'))
  assert.ok(fn.length > 0, 'blankFillerRows 必须存在')
  assert.ok(!/touch\(\)/.test(fn), '补空行不许动 head.detail（touch 会真写行）')
  assert.ok(!/items\.value\.push/.test(fn), '补空行不许往 items 里塞对象')
  assert.match(fn, /props\.editable/, '可编辑态不补（那条路由 blankRows watch 真铺行）')
  assert.match(fn, /Number\(dt\?\.blankRows\)/, '行数取配置 dt.blankRows')
})

test('④ 序号口径与可编辑态预铺一致：只有 autoSeqBar 表才印序号', () => {
  const fn = panels.slice(panels.indexOf('function blankFillerCell'))
  assert.match(fn, /c\.key !== '序号'/, '非序号列留空')
  assert.match(fn, /autoSeqBar/, '序号只给 autoSeqBar 表')
})
