/**
 * qcProcInspRequired.test.js —— 出货检验(功能/表观)纸面「红框四项必填」钉子
 *
 * 【2026-12-07 用户口径】附《出货检验表观》截图:
 *   「出货检验（功能）和出货检验（表观）需要能实现红框内的内容必填」
 *   红框 = ① 明细「检验项目」 ② 明细列「本批结果判断」
 *          ③ 表尾「检验结论」 ④ 表尾「处理意见」
 *
 * 【实现口径】必填不写在组件里,唯一真源仍是 `yj_field.required`:
 *   · 迁移把四项 required=1(数据键:检验项目 / 结果判断 / 总结论 / 处理方式);
 *   · 拦截复用既有三道闸门(PanelxList.validateInlineDraft + ButtonService 保存两道 +
 *     提交审批/审核/审批通过那道);
 *   · 纸面只按同一份 isRequired 画红星。
 *
 * 【这张测试守什么】
 *   ① 迁移按**数据键**置位,而不是按纸面标签(踩坑铁律 ①:总结论≠检验结论、结果判断≠本批结果判断);
 *   ② 处理方式必须 place 去掉 detail + hidden=0 —— 否则前端会逐行索要处理意见 / 必填被隐藏字段跳过;
 *   ③ 纸面四个红框位置都挂 isReq 红星(用户能一眼看出必填);
 *   ④ 两张单确实共用 QcProcInspSheet(一处改两张单同时生效)。
 *
 * 单测跑不了布局/校验,按仓库既有做法读源码钉住(同 qcProcInspSheetLayout.test.js)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sheet = readFileSync(new URL('./QcProcInspSheet.vue', import.meta.url), 'utf8')
const list = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')
const mig = readFileSync(new URL('../../../../tools/migrate-qc-ship-required-20261208.sql', import.meta.url), 'utf8')

test('① 迁移按数据键置四项 required=1(两张单 × 四字段)', () => {
  assert.match(mig, /panel_code IN \(N'QC_PROC_INSP', N'QC_ASM_INSP'\)/,
    '迁移必须同时覆盖功能单与表观单')
  for (const [col, place] of [['检验项目', 'detail'], ['结果判断', 'detail'], ['总结论', 'header'], ['处理方式', 'header']]) {
    const block = mig.match(new RegExp(`UPDATE yj_field SET required = 1[\\s\\S]{0,200}?col_name = N'${col}'`))
    assert.ok(block, `迁移缺少「${col}」required=1`)
    assert.ok(block[0].includes(`N'${col}'`), `「${col}」必须按 col_name 置位(不能按纸面标签)`)
    assert.ok(mig.includes(`col_name = N'${col}' AND place LIKE N'%${place}%'`), `「${col}」的 place 条件要是 ${place}`)
  }
})

test('② 处理方式:place 去掉 detail + hidden=0(否则逐行误报 / 必填被跳过)', () => {
  assert.match(mig, /UPDATE yj_field SET place = N'header'[\s\S]{0,200}?col_name = N'处理方式'[\s\S]{0,120}?place LIKE N'%detail%'/,
    '处理方式必须从 place 里摘掉 detail —— 它只是表尾那一格')
  assert.match(mig, /UPDATE yj_field SET hidden = 0[\s\S]{0,160}?col_name = N'处理方式'/,
    '功能单处理方式原 hidden=1,必填会被 requiredEnforced 跳过 => 必须 hidden=0')
  assert.match(mig, /RAISERROR\(N'\[FAIL\] 处理方式 仍有 detail 位置或 hidden=1/,
    '迁移末尾要有处理方式 place/hidden 自检')
})

test('③ 纸面四个红框位置都挂 isReq 红星(检验项目/本批结果判断/检验结论/处理意见)', () => {
  const reqs = [
    ['检验项目', "isReq('检验项目')"],
    ['本批结果判断', "isReq('结果判断')"],
    ['检验结论', "isReq('总结论')"],
    ['处理意见', "isReq('处理方式')"],
  ]
  for (const [label, expr] of reqs) {
    assert.ok(sheet.includes(expr), `纸面「${label}」缺必填红星绑定 ${expr}`)
  }
  assert.match(sheet, /\.qr-req \{[\s\S]*?color:/, '必填红星要有样式(否则只是个不起眼的 *)')
})

test('④ isReq 读元数据 isRequired(必填可在字段管理里关掉,不是写死清单)', () => {
  const fn = sheet.match(/function isReq\(key\) \{[\s\S]*?\n\}/)
  assert.ok(fn, '找不到 isReq 判据')
  assert.match(fn[0], /fieldMap\.value\.get\(key\) \|\| detailFieldMap\.value\.get\(key\)/,
    '表头键与明细键都要查(总结论/处理方式在表头,检验项目/结果判断在明细)')
  assert.match(fn[0], /f\.isRequired/, '真源必须是元数据 isRequired(= yj_field.required)')
})

test('⑤ 两张单仍共用同一张纸面 => 一处必填两张单同时生效', () => {
  assert.match(list, /const PROC_INSP_SHEET_PANELS = \['QC_PROC_INSP', 'QC_ASM_INSP'\]/,
    'PROC_INSP_SHEET_PANELS 必须同时含功能单与表观单')
  assert.match(list, /function validateInlineDraft\(\)/, '保存/提交前的必填校验仍走 PanelxList')
})
