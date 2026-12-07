/**
 * workOrderPager.test.js —— 生产工单「分页 + 每页渲染」护栏(2026-12-04)
 *
 * 【用户口径】
 *   「这个日期列渲染慢和这个生产工单进入的渲染数量过多的问题需要给出方案解决处理,
 *     修改一下当前生产工单需要增加翻页。每页渲染方式怎么处理?」
 *
 * 【钉住的不可回退点】
 *   A. 生产工单改**分页**(el-pagination),表格只渲染当前页;2026-11-09 的「滚动加载」已下线
 *      (向下滚追加 50 行,实测每次追加 ~1.2s 长任务,且 DOM 行数无上限)。
 *   B. 日排产格子模型只给**当前页**的行算(`ensurePageDayCells`),不再在 applyDayPlan 里给全部行算
 *      (422 行 × 69 天 × 每格 5 个派生字段,进页面就白算 400 行用户看不见的格子)。
 *   C. 跨页勾选必须是 reserve-selection + row-key(结案/切单/打印/排产动作读 checked,翻页不能丢)。
 *   D. 导出/欠产汇总读 filtered(全量),不读当前页 —— 翻页不能改变导出条数与汇总数字。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const page = readFileSync(resolve(root, 'frontend/src/views/modules/plan/WorkOrderList.vue'), 'utf8')

test('A. 生产工单是分页,不是滚动加载', () => {
  assert.match(page, /<el-pagination[\s\S]{0,300}:total="filtered\.length"/, '要有 el-pagination,总数=筛选后条数')
  assert.match(page, /<el-table :data="pageRows"/, '表格数据 = 当前页切片')
  assert.match(page, /const PAGE_SIZES = \[20, 50, 100, 200\]/, '每页条数候选 20/50/100/200')
  assert.match(page, /const pageSize = ref\(readPageSize\(\)\)/, '每页条数按账号存本机')
  assert.match(page, /yj\.woListPageSize\./, '本机偏好键')
  // 旧实现必须彻底下线(否则两套渲染口径会打架)
  assert.doesNotMatch(page, /wol-loadmore/, '滚动加载状态条已移除')
  assert.doesNotMatch(page, /visibleCount|LOAD_BATCH/, 'visibleCount/LOAD_BATCH 已移除')
  assert.doesNotMatch(page, /function bindTableScroll/, '滚动监听已移除')
})

test('B. 日排产格子只给当前页的行算', () => {
  const ensure = page.slice(page.indexOf('function ensurePageDayCells'), page.indexOf('function ensurePageDayCells') + 400)
  assert.match(ensure, /for \(const r of pageRows\.value\)/, '只遍历当前页的行')
  assert.match(ensure, /buildRowDayCells\(r\)/, '按行算格子模型')
  assert.match(ensure, /r\.__dpStamp === stamp/, '已算过的行跳过(幂等)')
  // applyDayPlan 只作废版本号,不再逐行算
  const apply = page.slice(page.indexOf('function applyDayPlan'), page.indexOf('function loadDayPlan'))
  assert.doesNotMatch(apply, /row\.__dp = buildRowDayCells/, 'applyDayPlan 不能再给全部行算格子')
  assert.match(apply, /dpStamp\.value\+\+/, '换日计划要作废已算格子')
  // 进页面 / 翻页 / 筛选 / 改列设置 / 改日计划 后都要重算当前页
  assert.match(page, /function onPageChange\(p\)[\s\S]{0,200}ensurePageDayCells\(\)/, '翻页要重算当前页')
  assert.match(page, /function applyFilter\(\)[\s\S]{0,200}ensurePageDayCells\(\)/, '改筛选要重算当前页')
})

test('C. 跨页勾选保留 + 页面动作仍读 checked', () => {
  assert.match(page, /row-key="rowKey"/, 'el-table 需 row-key')
  assert.match(page, /type="selection"[^>]*reserve-selection/, '选择列要 reserve-selection')
  assert.match(page, /@selection-change="\(r\) => \(checked = r\)"/, '勾选存 checked')
})

test('D. 导出/欠产汇总读 filtered(全量),不读当前页', () => {
  const exportFn = page.slice(page.indexOf('function exportCsv'), page.indexOf('function exportCsv') + 1600)
  assert.match(exportFn, /filtered\.value\.map/, '导出按筛选后的全量行,不是当前页')
  const shortInfo = page.slice(page.indexOf('const shortInfo'), page.indexOf('const shortInfo') + 400)
  assert.match(shortInfo, /historyShortfalls\(filtered\.value/, '欠产汇总按全量筛选结果')
})

test('E. 首屏渐进:先出列表,日排产随后补(不再让 0.6s 的日排产挡着上屏)', () => {
  const load = page.slice(page.indexOf('async function load()'), page.indexOf('async function loadLines'))
  assert.match(load, /const progressive = rows\.value\.length === 0/, '只有「本来没数据」时才先出列表')
  assert.match(load, /if \(progressive\) await renderList\(list\)/, '先画列表')
  assert.match(load, /applyDayPlan\(list, dayPlan\)/, '日排产回来再补')
  assert.match(load, /if \(seq !== loadSeq\.value\) return/, '并发查询要丢弃过期响应(ref 读出来是代理,不能用身份比较)')
  assert.doesNotMatch(load, /rows\.value !== list/, '禁止用数组身份判断(ref 代理永远不等,会把日排产整段跳过)')
  assert.match(page, /async function renderList\(list\)/, '列表渲染抽成 renderList(两条路径共用)')
})