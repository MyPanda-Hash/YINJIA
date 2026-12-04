/**
 * railSort.js — 左栏「单据选择」列表的排序方式(2026-12-03)。
 *
 * 用户口径原话:「多一个可以设置的选项,就是可以选择未处理的先排序再按时间排序还是正常按时间
 * 顺序排序。每个列表都加上这个。」/「不是已审核或未转erp这两个标志都算,二级审核这些不管。」/
 * 「分页列表中涉及到已审核或者已转erp的才要。只管单据,和采购入库单前端格式一致的才要。
 *   像不合格处理单这些就不要」
 *
 * 口径落在这里(纯函数,由 business/railSort.test.js 钉死),组件只做渲染与上报:
 *   · `time`    = 老口径:单据日期倒序(最新在上),后端 ORDER BY 不变;
 *   · `pending` = **未处理优先**:未处理 = 不是已审核 **或** 未转ERP,组内仍按单据日期倒序;
 *   · 能力位由**后端**下发(`metadata.pendingSort` = 该面板的单据表上确有「是否已转ERP」列),
 *     前端**不自己维护面板名单** —— 不合格品处理单/各类检验单没有这一列,自然没有这个下拉。
 *
 * 为什么排序必须交给后端:左栏是 50 行/页的后端分页,前端排当前页 = 只把这 50 行里的未处理
 * 挑到最上面,翻页后又乱 ⇒ 等于骗人(与 selectVoucherDialog/rails 的既有口径一致)。
 */

/** 两种排序方式:值即传给后端的 `sortMode` 取值(`time` 缺省,不传等价)。 */
export const RAIL_SORT_TIME = 'time'
export const RAIL_SORT_PENDING = 'pending'

/** 下拉选项(label 是**中文原文**,渲染处走 tt() 出译名;顺序即下拉顺序)。 */
export const RAIL_SORT_OPTIONS = [
  { key: RAIL_SORT_TIME, label: '时间倒序' },
  { key: RAIL_SORT_PENDING, label: '未处理优先' },
]

/** 归一化:只认 'pending',其余(undefined/null/脏值/大写)一律 'time'(缺省行为不变)。 */
export function normalizeRailSort(mode) {
  return String(mode || '').trim() === RAIL_SORT_PENDING ? RAIL_SORT_PENDING : RAIL_SORT_TIME
}

/** 按面板记住的选择:localStorage 键(面板码为空时也有稳定键,不会写到别的面板头上)。 */
export function railSortStorageKey(panelCode) {
  return `mes_rail_sort_${String(panelCode || '').trim()}`
}

/**
 * 本次取数要不要带 `sortMode`。
 * @param {{enabled?:boolean, mode?:string}} o enabled = 本面板能力位(后端下发),mode = 当前选择
 * @returns {string|null} 'pending' 才带;'time' 返回 null(一个字节都不多发,后端缺省口径与改动前一致)
 */
export function railSortParam({ enabled, mode } = {}) {
  if (!enabled) return null
  return normalizeRailSort(mode) === RAIL_SORT_PENDING ? RAIL_SORT_PENDING : null
}

/** 本面板要不要出这个下拉(= 有这个能力位)。 */
export function railSortVisible(enabled) {
  return enabled === true
}
