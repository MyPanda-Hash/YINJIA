/**
 * workOrderReplenish.test.js —— 生产工单「补工单」护栏(2026-12-09)
 *
 * 【用户口径】
 *   「当前生产工单最后一个工序完成后产生的产成品入库单和当前的这个生产工单需求量不对应的时候,
 *    需要能增加一个补工单的功能,相当于新建一个工单补充这个工单量」。
 *
 * 【钉住的不可回退点】
 *   A. 缺口 = 需求数量 − 入库数量;待补 = 缺口 − 已补产数量(下限 0)。
 *   B. 补产数量必须**恰好等于待补数量**(v1 不做半补,否则原单「入库+补产≥排产」会提前闭环)。
 *   C. 页面必须有「补工单」按钮 + 弹窗 + 两个端点,权限词 replenish(不是复用 split)。
 *   D. 列表要有「是否补工单/补工单来源」两列,补产行打「补产」标。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { replenishGap, replenishRemaining, validateReplenishQty } from '../../../business/workOrderReplenish.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const page = readFileSync(resolve(root, 'frontend/src/views/modules/plan/WorkOrderList.vue'), 'utf8')

test('A. 缺口/待补:需求−入库、缺口−已补,下限 0', () => {
  assert.equal(replenishGap({ 需求数量: 919, 入库数量: 900 }), 19)
  assert.equal(replenishGap({ 需求数量: 919, 入库数量: 919 }), 0)
  assert.equal(replenishGap({ 需求数量: 919, 入库数量: 1000 }), 0, '超产不能算负缺口')
  assert.equal(replenishGap({}), 0)
  assert.equal(replenishGap({ 需求数量: '919', 入库数量: '899.5' }), 19.5, '字符串数量也要能算')

  assert.equal(replenishRemaining({ 缺口数量: 19, 已补产数量: 0 }), 19)
  assert.equal(replenishRemaining({ 缺口数量: 19, 已补产数量: 19 }), 0)
  assert.equal(replenishRemaining({ 缺口数量: 19, 已补产数量: 25 }), 0, '已补超缺口也不能算负')
})

test('B. 补产数量校验:整笔补、不可补、数量为 0', () => {
  const ok = { 可补: true, 待补产数量: 19 }
  assert.equal(validateReplenishQty(ok, 19).ok, true)
  assert.equal(validateReplenishQty(ok, 19.0001).ok, true, '4 位精度内视为相等')
  assert.equal(validateReplenishQty(ok, 10).ok, false, '半补必须拒绝')
  assert.equal(validateReplenishQty(ok, 0).ok, false)
  assert.equal(validateReplenishQty(null, 19).ok, false)

  const blocked = { 可补: false, 不可补原因: '还有未审核入库单', 待补产数量: 19 }
  const r = validateReplenishQty(blocked, 19)
  assert.equal(r.ok, false)
  assert.match(r.message, /未审核入库单/, '不可补原因要原样透出')
})

test('C. 页面接上按钮/弹窗/端点,且用独立权限词 replenish', () => {
  assert.match(page, /canDo\('replenish'\)/, '按钮按 replenish 词显隐')
  assert.match(page, /\/px\/workOrderList\/replenishPreview/, '预览端点')
  assert.match(page, /\/px\/workOrderList\/replenish'/, '建单端点')
  assert.match(page, /async function openReplenish\(\)/, '打开弹窗')
  assert.match(page, /async function doReplenish\(\)/, '提交补工单')
  assert.match(page, /validateReplenishQty\(/, '提交前走共用校验')
})

test('D. 列表有补产标识两列,补产行打「补产」标', () => {
  assert.match(page, /\{ prop: '是否补工单'/, '列定义:是否补工单')
  assert.match(page, /\{ prop: '补工单来源'/, '列定义:补工单来源')
  assert.match(page, /row\.是否补工单 === 'Y'/, '补产行渲染标')
  assert.match(page, /tt\('补产'\)/, '标签走 tt() 多语言')
})
