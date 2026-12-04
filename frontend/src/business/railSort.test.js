import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  RAIL_SORT_OPTIONS, RAIL_SORT_TIME, RAIL_SORT_PENDING,
  normalizeRailSort, railSortStorageKey, railSortParam, railSortVisible,
} from './railSort.js'

/**
 * railSort.test.js — 左栏列表「未处理优先」排序(2026-12-03)
 *
 * 钉住用户口径:
 *   ① 两种排序:时间倒序(缺省)/ 未处理优先;
 *   ② 未处理 = 不是已审核 或 未转ERP —— 由**后端**按 是否已转ERP 列 + yj_doc_status.shr 判,
 *      前端只负责选与传参;
 *   ③ 能力位由后端下发(metadata.pendingSort):没有该列的面板(不合格品处理单/各类检验单)
 *      不出下拉、也不传参;
 *   ④ 选择按面板记住;不选(或脏值)一律回落到时间倒序 = 与改动前同样的请求。
 */

test('下拉选项:时间倒序在前、未处理优先在后,取值即后端 sortMode', () => {
  assert.deepEqual(RAIL_SORT_OPTIONS.map((o) => o.key), ['time', 'pending'])
  assert.deepEqual(RAIL_SORT_OPTIONS.map((o) => o.label), ['时间倒序', '未处理优先'])
  assert.equal(RAIL_SORT_OPTIONS[0].key, RAIL_SORT_TIME)
  assert.equal(RAIL_SORT_OPTIONS[1].key, RAIL_SORT_PENDING)
})

test('归一化:只认 pending,其余(空/脏值/大写)一律 time', () => {
  assert.equal(normalizeRailSort('pending'), 'pending')
  assert.equal(normalizeRailSort(' PENDING '), 'time', '后端只认小写常量,不做大小写兼容')
  assert.equal(normalizeRailSort('time'), 'time')
  assert.equal(normalizeRailSort(''), 'time')
  assert.equal(normalizeRailSort(null), 'time')
  assert.equal(normalizeRailSort(undefined), 'time')
  assert.equal(normalizeRailSort(123), 'time')
})

test('记忆键按面板分开:不同面板互不串味,空面板码也有稳定键', () => {
  assert.equal(railSortStorageKey('PURCHASE_IN'), 'mes_rail_sort_PURCHASE_IN')
  assert.equal(railSortStorageKey('SALE_OUT'), 'mes_rail_sort_SALE_OUT')
  assert.notEqual(railSortStorageKey('PURCHASE_IN'), railSortStorageKey('SALE_OUT'))
  assert.equal(railSortStorageKey(''), 'mes_rail_sort_')
  assert.equal(railSortStorageKey(null), 'mes_rail_sort_')
  assert.equal(railSortStorageKey('  SALE_IN '), 'mes_rail_sort_SALE_IN', '面板码去空格')
})

test('请求参数:只有「有能力位 + 选了未处理优先」才带 sortMode', () => {
  assert.equal(railSortParam({ enabled: true, mode: 'pending' }), 'pending')
  // 选了时间倒序 = 不发参数(后端缺省口径 = 单据日期倒序,与改动前的请求逐字一致)
  assert.equal(railSortParam({ enabled: true, mode: 'time' }), null)
  // 没能力位的面板(不合格品处理单/检验单):哪怕本地存了 pending 也不发
  assert.equal(railSortParam({ enabled: false, mode: 'pending' }), null)
  assert.equal(railSortParam({}), null)
  assert.equal(railSortParam(), null)
})

test('能力位只认严格 true:后端没下发/下发 false 都不出下拉', () => {
  assert.equal(railSortVisible(true), true)
  assert.equal(railSortVisible(false), false)
  assert.equal(railSortVisible(undefined), false)
  assert.equal(railSortVisible(null), false)
  assert.equal(railSortVisible('true'), false, '字符串 true 不放行(避免配置写错就冒出下拉)')
})
