import test from 'node:test'
import assert from 'node:assert/strict'
import { initialRecipeRows, powderRows, recipeTemplateForm, decodeRecipeInputs, encodeRecipeInputs } from './recipeInputs.js'
import { invRowsOfKind, invSearchOptions, buildRecipeRows } from './recipeRows.js'
import { slotsFromRows, materialRowCount, moisturePercent } from './recipeSheet.js'

test('旧系统模板仅重置切数和两项公差，保留专用产品模板及本单参数', () => {
  const template = { cavities: 3, length_tol_low: 5, length_tol_high: 6, conversion_ratio: 0.65 }
  const system = recipeTemplateForm(template, false)
  assert.deepEqual([system.cavities, system.length_tol_low, system.length_tol_high, system.conversion_ratio],
    ['1', '2.5', '2.5', '0.65'])
  const form = recipeTemplateForm(template, true)
  assert.deepEqual([form.cavities, form.length_tol_low, form.length_tol_high], ['3', '5', '6'])
  const rows = initialRecipeRows([])
  rows[5].物料种类 = ''
  rows[9].物料种类 = '炭粉'
  const saved = decodeRecipeInputs(encodeRecipeInputs({ form, rows, moisture: ['5.00'] }))
  assert.deepEqual(saved.form, form)
  assert.deepEqual(saved.rows, rows)
  assert.equal(saved.moisture[0], '5.00')
})

test('空白和预铺行默认分类，已有行不改，分类占位不算物料也不回填', () => {
  const source = Array.from({ length: 10 }, (_, i) => ({ 序号: String(i + 1) }))
  for (const rows of [initialRecipeRows([]), initialRecipeRows(source)]) {
    assert.deepEqual(rows.map(r => r.物料种类), [...Array(5).fill(''), '胶粉', '胶粉', ...Array(3).fill('功能料-颗粒')])
    assert.equal(materialRowCount(rows), 0)
    assert.deepEqual(buildRecipeRows(rows, []), [])
    assert.equal(slotsFromRows(rows).slots[7].rowIndex, 7)
  }
  assert.equal(source[5].物料种类, undefined)
  source[5].物料种类 = '折算物料'
  assert.equal(initialRecipeRows(source)[5].物料种类, '折算物料')
  assert.equal(initialRecipeRows(source.slice(0, 6)).length, 6)
})

test('第六行胶粉候选按类别全等筛，再按编号或名称过滤', () => {
  const rows = ['胶粉 ', '胶粉新', '功能料-颗粒'].map((所属类别, i) => ({ 所属类别, 存货编码: 'YJ-' + i, 存货名称: '测试料' }))
  const pool = invRowsOfKind(rows, initialRecipeRows([])[5].物料种类)
  for (const kw of ['', 'yj-', '测试']) {
    assert.deepEqual(invSearchOptions(pool, '物料编号', kw).options, [{ value: 'YJ-0', label: 'YJ-0 — 测试料' }])
  }
})

test('含水率按粉料位映射至原行，跳过胶粉和颗粒料', () => {
  const rows = ['胶粉', '炭粉', '功能料-颗粒', '功能料-粉末'].map(物料种类 => ({ 物料种类 }))
  const mapped = powderRows(slotsFromRows(rows).slots, rows)
  assert.deepEqual(rows.map(r => mapped.indexOf(r)), [-1, 0, -1, 1])
  assert.equal(moisturePercent(['2', '8.5'][mapped.indexOf(rows[3])]), 0.085)
})
