/**
 * batchPrintedGroups.js —— 「分批送料」已打印隔离行：同一订单行先汇总，点开再看批次明细。
 *
 * 背景（2026-12-17 用户口径）：
 *   「已打印的相同行号能不能先做个汇总，有个扩展点击可以看所有的详情。」
 *   一张采购订单行打了好几张材料码时，已打印层会为每个打印批次各出一行（`...#行id@打印行id`），
 *   相同「行号」的批次有十几行甚至几十行，一屏全是同一行号的重复明细。
 *
 * 口径：
 *   · 分组键 = 隔离行 lineKey 去掉 `@打印行id`，即**订单行身份**（同一行号 / 同一物料）；
 *     拿不到 `@` 时退回「行号 + 物料编码」，保证旧数据也能分组；
 *   · **只有 2 行以上**才生成汇总行；单行组原样出明细（多一层折叠没有意义）；
 *   · 汇总行展示：行号/物料/规格/单位（取组内首行）+ 数量/已送/已退回/剩余/可送上限（求和）
 *     + 金蝶未入库/占用数量/占用单据（订单行级，组内相同，取首行，不求和）
 *     + 状态（全部已完成才算已完成；全部占用才算全部占用）
 *     + 批次数 / 打印单数 / 最近打印时间；
 *   · 展开态由调用方给（Set / 数组都认），本文件只负责把分组拍平成表格行：
 *     折叠 = 只出汇总行；展开 = 汇总行 + 组内明细。
 *
 * 纯函数，便于 `node --test` 直接覆盖；组件见 core/views/BatchSendDialog.vue。
 */

/** 汇总行的 lineKey 前缀（与真实隔离行 `单号#行id@打印行id` 不可能撞） */
export const PRINTED_GROUP_PREFIX = '__printed_group__'

const SUM_FIELDS = ['数量', '已送数量', '已退回数量', '剩余数量', '可送上限']

/** 数值化：空值/非数字按 0（与组件里 Number(... || 0) 的容错一致） */
function numOf(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** 行的小数位数（服务端逐行下发；缺省 2，夹在 0~4） */
function precisionOf(row) {
  const n = Number(row?.小数位数)
  if (!Number.isFinite(n)) return 2
  return Math.max(0, Math.min(4, Math.trunc(n)))
}

function groupPrecision(rows) {
  if (!rows.length) return 2
  return Math.min(4, Math.max(...rows.map(precisionOf)))
}

/** 按精度四舍五入（先乘后除，吃掉 0.1+0.2 这类浮点尾数） */
export function roundTo(value, decimals = 2) {
  const p = 10 ** Math.max(0, Math.min(4, Math.trunc(Number(decimals) || 0)))
  return Math.round((numOf(value) + Number.EPSILON) * p) / p
}

/** 组内某字段求和，按组的数量精度归整 */
export function sumRowsField(rows, field, decimals) {
  const list = Array.isArray(rows) ? rows : []
  const p = decimals === undefined ? groupPrecision(list) : decimals
  return roundTo(list.reduce((sum, r) => sum + numOf(r?.[field]), 0), p)
}

/** 组内按行键取值求和（本次送料数量 / 赠品数量都用它），按给定精度或组的数量精度归整 */
export function sumRowsMap(rows, map, decimals) {
  const list = Array.isArray(rows) ? rows : []
  const p = decimals === undefined ? groupPrecision(list) : decimals
  return roundTo(list.reduce((sum, r) => sum + numOf(map?.[r?.lineKey]), 0), p)
}

/** 分组键：隔离行 lineKey 去掉 `@打印行id` = 所属订单行；兜底「行号 + 物料编码」 */
export function printedGroupKeyOf(row) {
  const lineKey = String(row?.lineKey ?? '')
  const at = lineKey.indexOf('@')
  if (at > 0) return lineKey.slice(0, at)
  if (lineKey) return lineKey
  return `${row?.行号 ?? ''}|${row?.物料编码 ?? ''}`
}

function uniqueTexts(rows, field) {
  const out = []
  const seen = new Set()
  for (const r of rows) {
    const v = r?.[field]
    if (v === null || v === undefined) continue
    const text = String(v).trim()
    if (!text || seen.has(text)) continue
    seen.add(text)
    out.push(text)
  }
  return out
}

function latestText(rows, field) {
  let latest = ''
  for (const r of rows) {
    const text = String(r?.[field] ?? '').trim()
    if (text && text > latest) latest = text
  }
  return latest
}

/** 一个分组 → 汇总行（保留首行的描述字段；订单行级字段取首行；数量类字段求和） */
function summaryOf(key, rows) {
  const first = rows[0] || {}
  const decimals = groupPrecision(rows)
  const summary = {
    lineKey: PRINTED_GROUP_PREFIX + key,
    // 让现有模板的 `row.rowKind === 'printed'` 判断不会误当普通隔离行处理
    rowKind: 'printedGroup',
    __group: true,
    __groupKey: key,
    __count: rows.length,
    __rows: rows,
    __batchNos: uniqueTexts(rows, '批次号'),
    __printDocs: uniqueTexts(rows, '打印单号'),
    __latestPrintTime: latestText(rows, '打印时间'),
    // 描述字段：同组必然相同，直接取首行
    行号: first.行号,
    物料编码: first.物料编码,
    物料名称: first.物料名称,
    规格型号: first.规格型号,
    计量单位: first.计量单位,
    小数位数: decimals,
    // 订单行级字段（组内每行都一样）：取首行，**不能求和**
    订单数量: first.订单数量,
    已打印数量: first.已打印数量,
    金蝶未入库数量: first.金蝶未入库数量,
    在途占用数量: first.在途占用数量,
    可用数量: first.可用数量,
    占用单据: first.占用单据,
    // 状态汇总：全部完成才叫完成，全部占用才叫占用；有一行还能送就显示可加入
    已完成: rows.length > 0 && rows.every((r) => !!r?.已完成),
    占用满: rows.length > 0 && rows.every((r) => !!r?.占用满),
  }
  for (const field of SUM_FIELDS) summary[field] = sumRowsField(rows, field, decimals)
  return summary
}

/**
 * 已打印行 → 分组列表（保持原有行顺序；组内顺序同样保持）。
 * @param {Array<object>} rows 已打印隔离行（rowKind='printed'）
 * @returns {Array<{key:string, rows:Array, count:number, summary:object}>}
 */
export function groupPrintedRows(rows) {
  const list = Array.isArray(rows) ? rows : []
  const byKey = new Map()
  const groups = []
  for (const row of list) {
    if (!row) continue
    const key = printedGroupKeyOf(row)
    let entry = byKey.get(key)
    if (!entry) {
      entry = { key, rows: [] }
      byKey.set(key, entry)
      groups.push(entry)
    }
    entry.rows.push(row)
  }
  return groups.map((g) => ({
    key: g.key,
    rows: g.rows,
    count: g.rows.length,
    summary: summaryOf(g.key, g.rows),
  }))
}

/**
 * 分组 → 表格当前要显示的行（折叠只剩汇总行，展开再加明细；单行组原样出明细）。
 * @param {Array} groups groupPrintedRows 的结果
 * @param {Set|Array} expandedKeys 已展开的分组 key
 */
export function buildPrintedViewRows(groups, expandedKeys) {
  const isOpen = (key) => {
    if (expandedKeys instanceof Set) return expandedKeys.has(key)
    if (Array.isArray(expandedKeys)) return expandedKeys.includes(key)
    return false
  }
  const out = []
  for (const g of Array.isArray(groups) ? groups : []) {
    if (!g || !Array.isArray(g.rows) || !g.rows.length) continue
    const summary = g.summary || summaryOf(g.key, g.rows)
    if (g.rows.length <= 1) {
      out.push(...g.rows)
      continue
    }
    out.push(summary)
    if (isOpen(g.key)) out.push(...g.rows)
  }
  return out
}
