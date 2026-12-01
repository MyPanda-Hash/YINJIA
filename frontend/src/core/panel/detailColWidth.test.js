/**
 * detailColWidth.test.js —— 明细/档案表格列宽的钉子(用户口径 2026-11-30)
 *
 * 【用户口径】「样品检验的送样登记表表格需要能够显示多行文本。」
 *   截图红框:测试周期 `2-3个工作日出数据，5...` / 检测标准备注 `生活饮用水标准检验方法` 全被省略号截断。
 *
 * 【钉住四件事】—— 只改元数据(字段类型)不改列宽时,长段落会被挤成细条(实测 81px 列折 5 行、行高 97px):
 *   ① 普通列的列宽一字不动(档案面板靠标签宽等比铺满,不许因本改动漂移);
 *   ② 「多行文本」列认 yj_field.width(这是迁移里给长文本留的展开宽度);
 *   ③ 没配 width / 配得比标签宽还小 ⇒ 仍用标签宽(旧字段不变窄);
 *   ④ 组件真的用了它(PanelxList.blockCols 走 detailColWidth)——只改纯函数不改渲染层 = 白改。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MULTILINE_COL_MAX, labelColWidth, detailColWidth } from './detailColWidth.js'

const panelx = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')

test('① 普通列沿用旧口径(标签宽):测试周期=4字→96、标准方法检出限=7字→142、是否/日期/小数按类型', () => {
  assert.equal(labelColWidth({ dataType: '文本', label: '测试周期' }), 96)
  assert.equal(labelColWidth({ dataType: '文本', label: '标准方法检出限' }), 142)
  assert.equal(labelColWidth({ dataType: '文本', label: '备注' }), 96)
  assert.equal(labelColWidth({ dataType: '是否', label: '停用' }), 74)
  assert.equal(labelColWidth({ dataType: '日期', label: '单据日期' }), 136)
  assert.equal(labelColWidth({ dataType: '整数', label: '序号' }), 104)
  // 非多行文本列:yj_field.width 一律不认(既有面板版面不许动)
  assert.equal(detailColWidth({ dataType: '文本', label: '备注', width: 300 }), 96)
  assert.equal(detailColWidth({ dataType: '参照', label: '存货编码', width: 240 }), labelColWidth({ label: '存货编码' }))
})

test('② 多行文本列认 yj_field.width(送样登记表:测试周期 200 / 检测标准备注 260 / 备注 170)', () => {
  assert.equal(detailColWidth({ dataType: '多行文本', label: '测试周期', width: 200 }), 200)
  assert.equal(detailColWidth({ dataType: '多行文本', label: '检测标准备注', width: 260 }), 260)
  assert.equal(detailColWidth({ dataType: '多行文本', label: '备注', width: 170 }), 170)
})

test('③ 没配 width 或 width 比标签宽还小 ⇒ 仍用标签宽(旧字段不会变窄)', () => {
  assert.equal(detailColWidth({ dataType: '多行文本', label: '检验要求' }), labelColWidth({ label: '检验要求' }))
  assert.equal(detailColWidth({ dataType: '多行文本', label: '检验要求', width: 0 }), labelColWidth({ label: '检验要求' }))
  assert.equal(detailColWidth({ dataType: '多行文本', label: '检验要求', width: 60 }), labelColWidth({ label: '检验要求' }))
  assert.equal(detailColWidth(null), 96)
})

test('④ 封顶 MULTILINE_COL_MAX:登记再宽也不许挤死其它列', () => {
  assert.equal(detailColWidth({ dataType: '多行文本', label: '备注', width: 9999 }), MULTILINE_COL_MAX)
  assert.ok(MULTILINE_COL_MAX >= 260, '送样登记表检测标准备注 260 必须能完整生效')
})

test('⑤ 渲染层真的接了:PanalxList 明细列宽 = 标签宽 + 内容自适应(档案页走 detailColWidth),报表仍走 fitColWidth', () => {
  assert.ok(panelx.includes("import { labelColWidth, detailColWidth } from '@core/panel/detailColWidth'"),
    'PanelxList 必须从 detailColWidth 模块取列宽')
  // 2026-12-02 合并远端「明细列宽按内容自适应」:标签宽用 labelColWidth,单据页再掺内容宽,
  // 档案页(rows=null)走 detailColWidth(多行文本认 yj_field.width)。
  assert.ok(panelx.includes('const base = labelColWidth(f)'), 'blockCols 的标签宽必须走 labelColWidth')
  assert.ok(panelx.includes('fitColWidth(base, f.width, rows.map((r) => r[c]))'),
    '单据明细列宽必须掺内容宽(2026-11-30 口径)')
  assert.ok(panelx.includes(': detailColWidth(f)'), '档案页列宽必须走 detailColWidth')
  assert.ok(panelx.includes('fitColWidth(labelColWidth(field), field.width, values)'),
    '报表列宽仍按「标签宽 → fitColWidth 掺入库宽/内容宽」,口径不许漂')
  assert.ok(!/function colW\(f\)/.test(panelx), '旧的本地 colW 应已被模块取代(禁止平行实现)')
})
