import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'
import { ASM_ROW_KEYS, asmDraftOf, asmDraftRow, asmVariantContent, removeAsmRow } from './asmVariantRows.js'

test('组装变体四列、插删行和填写提示有英语、日语文案', () => {
  const grid = readFileSync(new URL('./AsmVariantGrid.vue', import.meta.url), 'utf8')
  const keys = [...ASM_ROW_KEYS, '每行填写一道工序，后三列可空', ...Array.from(grid.matchAll(/tt\('([^']+)'\)/g), m => m[1])]
  for (const key of keys) for (const dict of [en.biz, ja.biz]) assert.ok(dict[key], key)
})

test('编辑组装工序不污染勾选数据，保存沿用四列 JSON，保留换行和竖线', () => {
  const source = [{ 工序: '检查', 工序控制内容: '尺寸|外观', 管控要求: '第一项\n第二项', 检查比例: '10%' }]
  const draft = asmDraftOf(source)
  assert.deepEqual(JSON.parse(asmVariantContent(draft).content), { v: 1, rows: source })
  draft[0].cells.工序 = '复检'
  assert.equal(source[0].工序, '检查')
  assert.equal(JSON.parse(asmVariantContent(draft).content).rows[0].工序, '复检')
})

test('按顺序保存，忽略空行，后三列可空，未填工序名的非空行不能静默丢弃', () => {
  const draft = asmDraftOf([{ 工序: '工序甲' }, { 工序: ' 包装 ' }])
  draft.splice(1, 0, asmDraftRow())
  assert.deepEqual(JSON.parse(asmVariantContent(draft).content).rows[1],
    { 工序: '包装', 工序控制内容: '', 管控要求: '', 检查比例: '' })
  draft[1].cells.管控要求 = '无破损'
  assert.ok(asmVariantContent(draft).error)
  draft[1].cells.工序 = '外观'
  assert.deepEqual(JSON.parse(asmVariantContent(draft).content).rows.map(r => r.工序), ['工序甲', '外观', '包装'])
  removeAsmRow(draft, 1)
  assert.deepEqual(draft.map(r => r.cells.工序), ['工序甲', ' 包装 '])
})

test('新增和删除最后一道工序时保留一行可编辑的空格，空表不可入库', () => {
  const draft = asmDraftOf()
  assert.equal(draft.length, 1)
  draft[0].cells.工序 = '工序甲'
  removeAsmRow(draft, 0)
  assert.equal(draft.length, 1)
  assert.equal(draft[0].cells.工序, '')
  assert.ok(asmVariantContent(draft).error)
})
