import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from 'vue/compiler-sfc'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { recordSheetConfigs } from './recordSheetConfigs.js'
import { ledgerCell } from '../panel/ledgerCols.js'
import { orderedSheetRows, numberSheetRows } from '../panel/sheetRowOrder.js'
import en from '../../i18n/locales/en.js'
import ja from '../../i18n/locales/ja.js'

const sheet = recordSheetConfigs.QC_MATERIAL_TEST
const { ledger } = sheet.pages[1]
const blocks = [...sheet.sections, ...sheet.tailSections]
const cells = blocks.flatMap((section) => section.rows.flatMap((row) => row.grid))
const detail = sheet.dataTables[0]

test('测试项插在中间后按行号回显，删除后重排，其他纸面按原顺序显示', () => {
  const rows = [{ id: 1 }, { id: 2 }]
  const added = { id: 3 }
  numberSheetRows(detail, orderedSheetRows(detail, rows), added, rows[0])
  rows.push(added)
  assert.deepEqual(orderedSheetRows(detail, rows).map(r => r.id), [1, 3, 2])
  const kept = orderedSheetRows(detail, rows.slice(1))
  numberSheetRows(detail, kept)
  assert.deepEqual(kept.map(r => [r.id, r.行号]), [[3, 1], [2, 2]])
  assert.equal(orderedSheetRows({ cols: [{ key: '行号' }] }, rows), rows)
})

test('品质委托单只用本单的表头和一组可增删的测试明细，汇总不混入研发记录', () => {
  assert.deepEqual(sheet.pages.map((p) => p.title), ['新物料委托测试单', '委托测试汇总表'])
  assert.equal(sheet.head.docNoKey, '单据编号')
  assert.equal(sheet.dataTables.length, 1)
  assert.ok(!detail.filterKey && !detail.fixedRows && !detail.blankRows)
  assert.deepEqual(detail.cols.map((c) => c.key), ['行号', '测试项目', '测试方法', '测试标准', '测试结果', '单项判定', '备注'])
  assert.equal(detail.cols[0].seq, true)
  assert.equal(ledger.endpoint, undefined)
  const row = { 编号: 'WTC-001', 物料名称: '新物料', 供应商名称: '甲公司', 评估结论: '合格', 单据状态: '草稿' }
  const value = (label) => ledgerCell(ledger.cols.find((c) => c.label === label), row, 0)
  assert.deepEqual(['单据编号', '物料名称', '供应商名称', '评估结论', '单据状态'].map(value),
    ['WTC-001', '新物料', '甲公司', '合格', '草稿'])
})

test('页首、送样、测试明细、评估各行宽度一致，内容可以自然撑高', () => {
  const sum = (values) => values.reduce((a, b) => a + b, 0)
  assert.equal(sheet.grid.length, detail.cols.length)
  for (const section of blocks) {
    assert.equal(sum(section.cols), sum(sheet.grid))
    for (const { grid } of section.rows) assert.equal(sum(grid.map((c) => c.span || 1)), section.cols.length)
  }
  assert.ok(detail.cols.filter((c) => !c.seq && !c.type).every((c) => c.area))
  const typed = [...sheet.info, ...cells, ...detail.cols]
  const keys = (type) => typed.filter((c) => c.type === type).map((c) => c.key)
  assert.deepEqual(keys('date'), ['单据日期', '期望完成日期', '测试日期'])
  assert.deepEqual(keys('enum'), ['紧急程度', '评估结论', '单项判定'])
  assert.deepEqual(keys('decimal'), ['样品数量'])
})

test('纸面、汇总和固定选项均有英文与日文词条', () => {
  const words = new Set(['委托测试单', '单据编号：', ledger.emptyText, '合格', '不合格', '普通', '加急', '选择日期', '请选择'])
  for (const part of [...sheet.pages, ...sheet.info, ...blocks, ...cells, ...detail.cols, ...ledger.cols]) {
    for (const key of ['title', 'label', 'bar', 'ph', 'group']) if (part[key]) words.add(part[key])
  }
  for (const word of words) {
    assert.ok(en.biz[word], 'en ' + word)
    assert.ok(ja.biz[word], 'ja ' + word)
  }
})

test('固定选项只翻译标签，保留中文值，日期和小数在编辑、只读时可回显', async () => {
  const source = readFileSync(new URL('./RecordTypedCell.vue', import.meta.url), 'utf8')
  const { descriptor } = parse(source)
  const script = compileScript(descriptor, { id: 'record-cell', inlineTemplate: true }).content
    .replaceAll(/from ['"]vue['"]/g, 'from ' + JSON.stringify(import.meta.resolve('vue')))
    .replace("'@/core/panel/sheetDateCells'", JSON.stringify(import.meta.resolve('../panel/sheetDateCells.js')))
    .replace("import { tt } from '@/i18n'", "const tt = v => v === '合格' ? 'Pass' : v")
  const { default: Cell } = await import('data:text/javascript,' + encodeURIComponent(script))
  const render = (props) => {
    const app = createSSRApp(Cell, props)
    app.component('el-select', (_, { slots }) => h('select', slots.default()))
    app.component('el-option', (props) => h('option', { value: props.value }, props.label))
    for (const tag of ['el-date-picker', 'el-input-number']) {
      app.component(tag, { props: ['modelValue'], render() { return h('input', { value: this.modelValue }) } })
    }
    return renderToString(app)
  }
  const choice = { type: 'enum', modelValue: '合格', options: [{ label: '合格', value: '合格' }] }
  assert.match(await render({ ...choice, editable: true }), /value="合格"[^>]*>Pass</)
  assert.match(await render(choice), />Pass</)
  for (const editable of [true, false]) {
    assert.match(await render({ editable, type: 'date', modelValue: '2026/12/7' }), /2026-12-07/)
    assert.match(await render({ editable, type: 'decimal', modelValue: '0.125' }), /0\.125/)
  }
})
