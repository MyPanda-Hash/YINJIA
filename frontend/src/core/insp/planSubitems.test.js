import test from 'node:test'
import assert from 'node:assert/strict'
import { recordSheetConfigs } from '../views/recordSheetConfigs.js'
import { detailRowsOf, specDrift } from './specCarry.js'
import { applyReviewedNames, planNameRepairs, planSpecReview } from './planSubitems.js'

const afs = recordSheetConfigs.RD_INSP_PLAN.autoFillSpec
const legacyItem = { 检验项目: '指标甲性能测试·初始指标甲结果', 检验要求: '要求甲', 检验方法: '取样' }
const initial = { 检验项目: '项目己性能测试', 检验子项: '初始项目己结果', 检验要求: '要求乙', 检验方法: '初始取样' }
const life = { 检验项目: '项目己性能测试', 检验子项: '*项目己周期', 检验要求: '模拟条件\n周期**次', 检验方法: '准备\n取样' }

test('旧合名与独立子项同时带入，同组共用序号，保留必检标记和换行', () => {
  const spec = [legacyItem, initial, life]
  const plan = detailRowsOf(afs, spec)
  assert.deepEqual(plan.map(r => [r.序号, r.控制项目]), [
    ['1', '指标甲性能测试·初始指标甲结果'],
    ['2', '项目己性能测试·初始项目己结果'],
    ['2', '项目己性能测试·*项目己周期'],
  ])
  assert.equal(plan[2].控制标准及要求, life.检验要求)
  assert.equal(plan[2].控制方法, life.检验方法)
  assert.equal(specDrift(spec, plan).drifted, false)
  const changed = { ...life, 检验子项: '*项目己周期复测' }
  assert.equal(specDrift([legacyItem, initial, changed], plan).drifted, true)
})

test('新旧字段混存时独立子项优先，相同子项不重复，空白子项沿用旧名', () => {
  for (const sub of ['指标甲周期', '初始指标甲结果', '  ']) {
    const spec = [{ ...legacyItem, 检验子项: sub }]
    const plan = detailRowsOf(afs, spec)
    assert.equal(plan[0].控制项目, '指标甲性能测试·' + (sub.trim() || '初始指标甲结果'))
    assert.equal(specDrift(spec, plan).drifted, false)
  }
})

test('仅补录项目、要求和方法唯一匹配的旧行，保留手改内容且重复执行无变化', () => {
  const spec = [initial, life]
  const old = { 控制项目: life.检验项目, 控制标准及要求: life.检验要求, 控制方法: life.检验方法, 备注: '保留' }
  const plan = [
    { ...old, 控制项目: '手填周期' },
    old,
    { ...old, 控制标准及要求: '其他要求' },
    { ...old, 控制方法: '其他方法' },
    { ...old, 控制项目: '项目己性能测试·手改子项' },
  ]
  const expected = structuredClone(plan)
  const repairs = planNameRepairs(spec, plan)
  assert.deepEqual(plan, expected)
  assert.deepEqual(repairs, [{ row: old, name: '项目己性能测试·*项目己周期' }])
  assert.equal(repairs[0].row, old)
  for (const { row, name } of repairs) row.控制项目 = name
  expected[1].控制项目 = '项目己性能测试·*项目己周期'
  assert.deepEqual(plan, expected)
  assert.deepEqual(planNameRepairs(spec, plan), [])
})

test('同组两个子项的要求、方法完全相同则跳过补录', () => {
  const ambiguous = [life, { ...life, 检验子项: '初始项目己结果' }]
  const plan = [{ 控制项目: life.检验项目, 控制标准及要求: life.检验要求, 控制方法: life.检验方法 }]
  assert.deepEqual(planNameRepairs(ambiguous, plan), [])
})

test('不同组的同名子项分开核对，调换要求也能发现', () => {
  const spec = ['项目己', '项目丁'].map((group, i) => ({
    检验项目: group + '性能测试', 检验子项: '初始结果', 检验要求: ['要求乙', '要求丙'][i],
  }))
  const plan = detailRowsOf(afs, spec)
  plan.reverse()
  assert.equal(specDrift(spec, plan).drifted, false)
  plan.forEach((row, i) => { row.控制标准及要求 = spec[i].检验要求 })
  assert.equal(specDrift(spec, plan).changed.length, 2)
})

test('确认前规格书失效、换单、候选变化及计划重复时均不写入', () => {
  const spec = { code: 'A', specNo: 'S' }
  const payload = { found: true, 产品编号: 'A', 单据编号: 'S', items: [initial, life] }
  const plan = detailRowsOf(afs, payload.items).map(r => ({ ...r, 控制项目: life.检验项目 }))
  const original = structuredClone(plan)
  const preview = planNameRepairs(payload.items, plan)
  assert.equal(preview.length, 2)
  assert.deepEqual(planSpecReview(payload.items, plan),
    { added: [], removed: [], changed: [], drifted: false, repairable: true })
  for (const patch of [{ found: false }, { 产品编号: 'B' }, { 单据编号: 'T' },
    { items: [initial] }, { items: [initial, { ...life, 检验子项: '新名称' }] }]) {
    assert.equal(applyReviewedNames(spec, { ...payload, ...patch }, plan, preview), false)
  }
  assert.equal(applyReviewedNames(spec, payload, original, preview), false)
  assert.equal(applyReviewedNames(spec, payload, [...plan, { ...plan[1] }], preview), false)
  assert.deepEqual(plan, original)
})

test('混合格式的模拟规格书仅补齐已有行，另行提示新增项目', () => {
  const rows = [
    ['表观-尺寸', '*整体尺寸\n（模拟样品）'], ['功能-指标乙性能测试', '*除指标乙周期'],
    ['功能-项目丙性能测试', '*项目丙周期'],
    ...['项目丁', '项目戊', '项目己'].flatMap(x => [
      [`功能-${x}性能测试`, `初始${x}结果`], [`功能-${x}性能测试`, `*${x}周期`],
    ]),
    ['功能-指标乙性能测试·初始指标乙结果'], ['功能-指标甲性能测试·*指标甲周期'],
    ...Array.from({ length: 15 }, (_, i) => ['其他项目' + i]),
  ]
  const items = rows.map(([检验项目, 检验子项], i) => ({ 检验项目, 检验子项, 检验要求: '要求' + i, 检验方法: '方法' + i }))
  const plan = detailRowsOf(afs, items.slice(0, 21)).map((row, id) => ({
    ...row, id, 控制项目: items[id].检验项目, 检测频率: '示例频率', 备注: '保留',
  })).reverse()
  const expected = structuredClone(plan)
  for (const row of expected) if (row.id < 9) row.控制项目 += '·' + items[row.id].检验子项
  const spec = { code: 'TEST-PRODUCT', specNo: 'S' }
  const payload = { found: true, 产品编号: spec.code, 单据编号: spec.specNo, items }
  const preview = planNameRepairs(items, plan)
  assert.equal(preview.length, 9)
  const review = planSpecReview(items, plan)
  assert.equal(review.repairable, true)
  assert.equal(review.added.length, 5)
  assert.deepEqual(review.removed, [])
  assert.equal(applyReviewedNames(spec, payload, plan, preview), true)
  assert.deepEqual(plan, expected)
  assert.deepEqual(planNameRepairs(items, plan), [])
  assert.equal(specDrift(items, plan).added.length, 5)
})
