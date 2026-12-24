import test from 'node:test'
import assert from 'node:assert/strict'
import { blankRecipeRow } from './recipeRows.js'
import { builtinDefaults, decodeRecipeInputs, encodeRecipeInputs, readRecipeInputs, saveRecipeInputs } from './recipeInputs.js'

function example() {
  return {
    form: { ...builtinDefaults(), cavities: '2', conversion_ratio: '0.650', length_tol_low: '7.50' },
    workshop: '2#', model: '35*10',
    moisture: ['0', '8.250', '', '5', '', '', '', '', '', ''],
    rows: [
      { 物料种类: '炭粉', 物料编号: '0001', 物料名称: '甲', 设计添加量: '' },
      { 物料种类: '胶粉', 物料编号: '0002', 物料名称: '乙', 设计添加量: '20.00%' },
      blankRecipeRow(),
    ],
  }
}

test('原样保留六项系数、车间型号、物料行、百分号、空行、零与含水率精度，排除派生值', () => {
  const input = example()
  Object.assign(input.rows[0], { id: 3, 实际添加比例: '80%', 单支物料含量: '34.6' })
  const content = encodeRecipeInputs(input)
  input.rows[0].物料名称 = '未保存'
  assert.deepEqual(decodeRecipeInputs(content), example())
  assert.equal(decodeRecipeInputs(null), null)
  assert.deepEqual(decodeRecipeInputs(encodeRecipeInputs({ ...input, rows: [] }), input.rows).rows, [])
})

test('纸面旧值只可用于同一物料的预览，不能改写本单输入或原单', () => {
  const input = example()
  const paper = [{ ...input.rows[0], 实际添加比例: '85%' }, { ...input.rows[1], 物料编号: '9', 单支物料含量: '100' }]
  const saved = decodeRecipeInputs(encodeRecipeInputs(input), paper)
  assert.equal(saved.rows[0].实际添加比例, '85%')
  assert.equal(saved.rows[1].单支物料含量, undefined)
  saved.rows[0].物料名称 = '临时'
  assert.equal(paper[0].物料名称, '甲')
})

test('格式异常不得按无记录处理', () => {
  const parsed = JSON.parse(encodeRecipeInputs(example()))
  for (const patch of [{ version: 2 }, { rows: [{}] }, { moisture: ['0'] }, { form: {} }]) {
    assert.throws(() => decodeRecipeInputs(JSON.stringify({ ...parsed, ...patch })))
  }
  assert.throws(() => decodeRecipeInputs(''))
})

test('读写仅按单号，首次携带 null，更新携带本单原值', async () => {
  const db = new Map()
  const request = {
    get: async (url, { params: { docNo } }) => {
      assert.equal(url, '/px/moldRecipeInputs')
      return { code: 200, data: { content: db.get(docNo) ?? null } }
    },
    post: async (url, { docNo, content, previous }) => {
      assert.equal(url, '/px/moldRecipeInputs')
      assert.equal(previous, db.get(docNo) ?? null)
      db.set(docNo, content)
      return { code: 200, data: { content } }
    },
  }
  const original = encodeRecipeInputs(example())
  const next = encodeRecipeInputs({ ...example(), workshop: '1#' })
  await saveRecipeInputs(request, 'A', original, await readRecipeInputs(request, 'A'))
  await saveRecipeInputs(request, 'A', next, await readRecipeInputs(request, 'A'))
  assert.equal(await readRecipeInputs(request, 'A'), next)
  assert.equal(await readRecipeInputs(request, 'B'), null)
})

test('HTTP 成功但业务失败、缺回读值或内容不一致都不能报保存成功', async () => {
  const content = encodeRecipeInputs(example())
  for (const response of [{ code: 403, data: { content } }, { code: 200, data: {} }, { code: 200, data: { content: 'wrong' } }]) {
    await assert.rejects(saveRecipeInputs({ post: async () => response }, 'A', content, null))
  }
  await assert.rejects(readRecipeInputs({ get: async () => ({ code: 200, data: {} }) }, 'A'))
  await assert.rejects(saveRecipeInputs({}, '', content, null))
  await assert.rejects(saveRecipeInputs({}, 'A', content, undefined))
})
