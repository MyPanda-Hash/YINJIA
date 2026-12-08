/**
 * submitConfirmPanels.test.js —— 「保存」在研发下游四张文件面板上显示为「提交审批」+ 二次确认
 *
 * 用户口径（2026-12-08）：「还有那个保存提交审批加上二次确认，实际上应该是显示的名字叫提交审批」，
 * 范围选定：成型工艺清单 / X烧结工艺清单 / 组装工艺清单 / 出货检验计划表。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const vue = readFileSync(fileURLToPath(new URL('./PanelxList.vue', import.meta.url)), 'utf8')

test('① 只登记这四张文件面板，别的面板「保存」语义不动', () => {
  const start = vue.indexOf('const SUBMIT_CONFIRM_PANELS = new Set([')
  assert.ok(start > 0, '缺 SUBMIT_CONFIRM_PANELS 常量')
  const end = vue.indexOf('])', start)
  const codes = vue.slice(start, end)
    .split(',')
    .map((s) => (s.match(/RD_[A-Z_]+/) || [''])[0])
    .filter((s) => s.startsWith('RD_'))
  assert.deepEqual(codes, ['RD_MOLD_PROC', 'RD_X_SINTER', 'RD_ASM_PROC', 'RD_INSP_PLAN'])
  for (const other of ['RD_PROD_INFO', 'RD_SPEC_DOC', 'RD_SAMPLE_EXT']) {
    assert.ok(!codes.includes(other), other + ' 的「保存」是真保存草稿，不能改成提交审批')
  }
})

test('② 侧栏按钮文案：保存 → 提交审批（主按钮与下拉项共用同一个映射）', () => {
  assert.ok(vue.includes("name === '保存' ? '提交审批' : name"), '缺保存→提交审批的文案映射')
  assert.ok(vue.includes('tt(sideBtnLabel(btnName(g)))'), '主按钮没走 sideBtnLabel')
  assert.ok(vue.includes('tt(sideBtnLabel(a))'), '下拉项没走 sideBtnLabel')
})

test('③ 点「提交审批」前必须二次确认，取消则不发请求', () => {
  const i = vue.indexOf('async function onSideAction(a)')
  assert.ok(i > 0, 'onSideAction 必须存在')
  const body = vue.slice(i, i + 1200)
  const confirmAt = body.indexOf('ElMessageBox.confirm')
  const buttonAt = body.indexOf('onButton(a)')
  assert.ok(confirmAt > 0, '缺二次确认')
  assert.ok(buttonAt > confirmAt, '必须先确认、确认通过后才 onButton')
  const between = body.slice(confirmAt, buttonAt)
  assert.ok(between.includes('catch (e)') && between.includes('return'), '用户取消时必须 return')
  assert.ok(body.includes("a === '保存'") && body.includes('needsSubmitConfirm.value'), '确认只对这四个面板的「保存」生效')
})
