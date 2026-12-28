import test from 'node:test'
import assert from 'node:assert/strict'
import { ROW_KINDS } from './calcEngine.js'
import { kindsOfXsinterRow } from './materialKindMap.js'
import { readRecipeInputs, saveRecipeInputs } from '../mold/recipeInputs.js'
import { inputUrl, sheetForm, sheetSlots, decodeInputs, encodeInputs, percentValue, validRecipeNumbers } from './recipeInputs.js'

test('参数允许空格和未填项，禁止无效数字及颗粒料百分数', () => {
  const slots = sheetSlots([])
  slots[5].design = ' 10.50% '
  slots[7].design = '0.2'
  assert.ok(validRecipeNumbers(sheetForm({}), slots))
  assert.equal(validRecipeNumbers({ rodOuter: '错误' }, slots), false)
  slots[7].design = '30%'
  assert.equal(validRecipeNumbers({}, slots), false)
})

test('压缩到第3行的胶粉回到胶粉1，粉料3仍可选炭粉，颗粒料不会变为百分数', () => {
  const rows = ['粉料1','粉料2','胶粉1','颗粒料3'].map((物料种类, i) =>
    ({ 序号: i + 1, 物料种类, 物料编号: 'T' + i, 设计添加量: '2.50' }))
  const slots = sheetSlots(rows)
  assert.equal(slots.length, 10)
  assert.equal(slots[2].code, '')
  assert.equal(ROW_KINDS[2], '粉料3')
  assert.ok(kindsOfXsinterRow(ROW_KINDS[2]).includes('炭粉'))
  assert.equal(slots[5].code, 'T2')
  assert.equal(slots[9].code, 'T3')
  assert.equal(rows[2].物料种类, '胶粉1')
})

test('X参数按单据读回空串、零、精度和物料位，不保存候选项', async () => {
  const saved = new Map()
  const request = {
    get: async (url, { params }) => {
      assert.equal(url, '/px/xSinterRecipeInputs')
      return { code: 200, data: { content: saved.get(params.docNo) ?? null } }
    },
    post: async (url, { docNo, content, previous }) => {
      assert.equal(url, '/px/xSinterRecipeInputs')
      assert.equal(previous, saved.get(docNo) ?? null)
      saved.set(docNo, content)
      return { code: 200, data: { content } }
    },
  }
  const form = sheetForm({ 炭棒内径: '20.0', 炭棒外径: '45.00', 密度参数上限: 0 })
  const rows = sheetSlots([{ 物料种类: '粉料3', 物料编号: 'TF', 设计添加量: '0.00' }])
  const content = encodeInputs(form, rows.map(row => ({ ...row, all: ['ignored'] })))
  await saveRecipeInputs(request, 'A', content, null, inputUrl)
  assert.deepEqual(decodeInputs(await readRecipeInputs(request, 'A', inputUrl)), { version: 1, form, rows })
  assert.equal(await readRecipeInputs(request, 'B', inputUrl), null)
  assert.equal(sheetForm({}).rodOuter, '')
  assert.equal(sheetForm({}).densHigh, '0.64')
  assert.throws(() => decodeInputs(encodeInputs(form, rows.slice(1))))
  assert.throws(() => decodeInputs('{'))
})

test('添加比例只去掉显示单位，保留数值精度与零', () => {
  assert.equal(percentValue('45.00%％'), '45.00')
  assert.equal(percentValue('0.5'), '0.5')
  assert.equal(percentValue(0), '0')
  assert.equal(percentValue(null), '')
})
