/**
 * qcCatalogDeadLinks.js — 待检验目录「挂靠单据已作废」的纯逻辑(2026-12-11)。
 *
 * 后端 `/px/qc/catalog/deadLinks` 返回的行形如:
 *   { id, 物料名称, 物料编码, 批次号, 检验单号, 检验单作废, 检验数据记录单号, 记录作废, 提示 }
 *
 * 纸面只做三件事:按行 id 建索引、取某行的死链、判断哪一侧已作废。
 * 不碰 DOM、不发请求 ⇒ 与 qcCatalogColumns 同族,可直接单测。
 */

/** 死链标签(显示前过 tt:数据键一律中文,不随语言变) */
export const DEAD_TAG = '已作废'

/**
 * 建索引:行 id → 死链信息。
 * 行 id 可能是数字或字符串(SQL int 与前端 JSON 两种来源),统一按 String 键。
 * @param {Array<object>} list 后端返回的死链行
 * @returns {Map<string, object>}
 */
export function indexDeadLinks(list) {
  const map = new Map()
  for (const it of Array.isArray(list) ? list : []) {
    if (!it || it.id === null || it.id === undefined) continue
    map.set(String(it.id), it)
  }
  return map
}

/**
 * 取某目录行的死链信息(没有 → null)。
 * @param {Map<string, object>} map indexDeadLinks 的返回值
 * @param {object} row 纸面行(qc_catalog_detail 一行)
 */
export function deadOf(map, row) {
  if (!map || !row || row.id === null || row.id === undefined) return null
  return map.get(String(row.id)) || null
}

/** 该行是否有任何一侧已作废(有死链信息即算) */
export function hasDeadSide(entry) {
  return !!(entry && (entry['检验单作废'] || entry['记录作废']))
}

/** 提示原文(后端已拼好"哪张单、何时、谁作废";缺省给空串,由调用方给 tt 兜底) */
export function deadReasonOf(entry) {
  if (!entry) return ''
  return String(entry['提示'] ?? '').trim()
}
