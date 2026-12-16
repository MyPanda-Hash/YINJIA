/**
 * 生产领料与仓库发料共用的扫码、分摊及纸面解析。
 * 发料端的 BOM用量 是生产申请的物料数量快照，不重复按成品件数换算。
 * 每轮只需一种物料有实发数量即可提交，组装和混料均允许超发并提示。
 */

import {
  makeBatchRows, autoAllocateFifo, isNonFifo, selectedBatchRows, parseWorkOrderCode,
} from './scanCode.js'
import { checkByNeed, allocateChecked } from './batchAlloc.js'

/** 四位小数取整(与后端 decimal(18,4) 同口径) */
export function round4(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return 0
  return Math.round(v * 10000) / 10000
}

/**
 * 解析 BOM「用量」列。
 *
 * 组装BOM表的 `用量` 是 nvarchar(60)(见 `migrate-rd-asm-bom-*` / 表结构),现场可能写成
 * `1` / `2.5` / `1/支` / `1PCS` / `0.5 kg`。规则:
 *   · 取**第一个数字**(含小数)作为用量;
 *   · 完全取不到数字 ⇒ 返回 0(页面显示「—」,**不猜**)。
 *
 * ⚠ 不在这里做"每单位用量 × 排产数量"的换算:用户口径是「按 BOM 展开用料,数量现场扫了再填」,
 *   自动乘出来的数字反而容易被误当成实际领用量。
 *
 * @param {any} raw 单元格原值
 * @returns {number} 用量(解析不出 = 0)
 */
export function parseUsage(raw) {
  const s = String(raw == null ? '' : raw).trim()
  if (!s) return 0
  const m = s.match(/-?\d+(?:\.\d+)?/)
  if (!m) return 0
  return round4(Number(m[0]))
}

/**
 * 后端明细行 → 页面行模型。
 *
 * @param {any[]} lines 后端 `/mobilePick/doc` 返回的 领料明细 / 退料明细
 * @param {'pick'|'back'} side
 * @returns {any[]} 每行 { 行号, 编码, 名称, 规格, 单位, 仓库, 数量, 批号, BOM用量, 已扫 }
 */
export function toRows(lines, side = 'pick') {
  return (Array.isArray(lines) ? lines : []).map((l) => ({
    行号: String(l?.行号 ?? ''),
    编码: String(l?.编码 ?? '').trim(),
    名称: String(l?.名称 ?? '').trim(),
    规格: String(l?.规格 ?? '').trim(),
    单位: String(l?.单位 ?? '').trim(),
    仓库: String(l?.仓库 ?? '').trim(),
    仓库编码: String(l?.仓库编码 ?? '').trim(),
    数量: round4(l?.数量),
    批号: String(l?.批号 ?? '').trim(),
    明细备注: String(l?.明细备注 ?? '').trim(),
    BOM用量: parseUsage(l?.BOM用量),
    // 半成品标记(2026-11-16):必须原样带过来 —— 丢了它,pickProgress 会把半成品
    // 当成"还没领的那一项",提交闸门永远过不去
    半成品: !!l?.半成品,
    // 退料默认 0 且**不算已扫**(用户口径「退料默认数量为0。可以不进行退料操作」);
    // 领料侧"有数量"即视为已领(用户口径「每行都有领料数量(>0)就算完成」)
    已扫: side === 'pick' ? round4(l?.数量) > 0 : round4(l?.数量) > 0,
  }))
}

/**
 * 该物料的**允许填多少**(用户口径:库存总量,跨批次合计)。
 *
 * @param {any[]} batchRows `scanCode.makeBatchRows` 的结果
 * @param {'pick'|'back'} side 领料看库存;退料看这单已领多少
 * @param {number} [picked] 退料侧:该物料已领数量
 * @returns {number}
 */
export function maxQtyOf(batchRows, side = 'pick', picked = 0) {
  if (side === 'back') return round4(Math.max(0, Number(picked) || 0))
  const total = (Array.isArray(batchRows) ? batchRows : [])
    .reduce((s, b) => s + round4(b?.avail), 0)
  return round4(total)
}

/**
 * 把「本次要填的数量」拆到批次上 —— **只在勾选的批次里、按顺序扣**。
 *
 * 用户口径(2026-11-28):「可勾选,按勾选的批次号再进行自动填入和排序,自动填入数量,
 * 按顺序扣批次号」⇒
 *   · 本函数**先按规则自动勾选**({@link autoSelect} → 勾够本次数量为止),再按顺序扣;
 *   · 用户手动改过勾选后,页面改用 {@link reallocate}(保留他的勾选,只重算数量);
 *   · 扫到的码里带批号 ⇒ 那一批排最前(用 opts.firstLot 传)。
 *
 * @param {any[]} batchRows makeBatchRows 结果(PC0000 已在最前,其余按 FIFO)
 * @param {number} need 本次要填的总量
 * @param {{ firstLot?: string }} [opts] firstLot = 码里带的批号(那一批优先扣)
 * @returns {{rows: any[], allocated: number, shortage: number, nonFifo: boolean}}
 */
export function allocateForQty(batchRows, need, opts = {}) {
  const checked = checkByNeed(batchRows, need, opts)
  const r = allocateChecked(checked, need, opts)
  return {
    rows: r.rows,
    allocated: r.allocated,
    shortage: r.shortage,
    nonFifo: isNonFifo(r.rows),
  }
}

/**
 * 重算数量,**保留现场手动的勾选**(勾选一变 / 数量一变就调它)。
 *
 * <p>与 {@link allocateForQty} 的差别只有一个:不重新自动勾选 ——
 * 现场特意取消掉的批次不能再被"自动勾回来"。
 *
 * @param {any[]} batchRows 已带 checked 的批次行
 * @param {number} need 本次总量
 * @param {{ firstLot?: string }} [opts]
 */
export function reallocate(batchRows, need, opts = {}) {
  const r = allocateChecked(batchRows, need, opts)
  return {
    rows: r.rows,
    allocated: r.allocated,
    shortage: r.shortage,
    nonFifo: isNonFifo(r.rows),
  }
}

/**
 * 扫到物料码后,把「扫到的那一批」优先填满(其余按先进先出补)。
 *
 * 口径(2026-10-21 定,2026-11-28 起走批号优先 + 勾选分配这一套):
 *   · 码里带了批次 ⇒ 先填那一批(最多填到它的可用量),不够再按顺序往后面的批补;
 *   · 码里没带批次 ⇒ 纯先进先出(PC0000 在最前)。
 *
 * @param {any[]} batchRows makeBatchRows 结果(scanned 标记已由 makeBatchRows 置好)
 * @param {number} need 本次要填的量
 */
export function allocateScannedFirst(batchRows, need) {
  const hit = (Array.isArray(batchRows) ? batchRows : []).find((b) => b && b.scanned)
  const firstLot = String(hit?.lot || '').trim()
  if (firstLot) return allocateForQty(batchRows, need, { firstLot })
  return allocateForQty(batchRows, need)
}

/**
 * 旧版逐项填写进度。分轮发料请用 issueDraft。
 *
 * 用户口径:二次确认「每行都有领料数量(>0)就算完成」。
 * 注意:是**领料侧**每行都有数量;退料侧全是 0 完全正常(不做退料)。
 *
 * @param {any[]} pickRows `toRows(pick明细,'pick')` 的结果
 * @returns {{ok: boolean, total: number, done: number, missing: string[]}}
 */
export function pickProgress(pickRows) {
  // 半成品(物料编码含 **TB)只显示、不领料、可跳过(2026-11-16 用户口径):
  //   它**不算进分母** —— 否则进度永远差一项,"全部领完才能提交"这道闸门就永远过不去。
  const rows = (Array.isArray(pickRows) ? pickRows : []).filter((r) => !r?.半成品)
  const total = rows.length
  const missing = rows.filter((r) => round4(r?.数量) <= 0).map((r) => String(r?.编码 || r?.名称 || ''))
  const done = total - missing.length
  return { ok: total > 0 && missing.length === 0, total, done, missing }
}

/** 台账累计只含有效出库单，扫码暂存单独显示。 */
export function pickedShownQty(row) {
  return round4(row?.已提交数量 || 0)
}

export function remainingPick(row) {
  return Math.max(0, round4(Number(row?.BOM用量 || 0) - pickedShownQty(row)))
}

export function suggestedPick(row) {
  return Number(row?.当前数量) > 0 ? round4(row.当前数量) : remainingPick(row)
}

/** 超发只提示，不限制仓库实发。库存不足另行确认。 */
export function exceedsRequest(row, qty) {
  return round4(qty) > remainingPick(row)
}

/** 仓库按有效暂存的物料种数决定能否提交，不能跨计量单位相加。 */
export function issueDraft(rows) {
  const items = rows.filter(r => !r.半成品 && round4(r.数量) > 0)
  return {
    count: items.length,
    excess: items.find(r => exceedsRequest(r, r.数量)),
  }
}

// 领用时以实物查批次并出库。清零按需求行撤回，即使刚刚停用了替代规则也可操作。
export function issueDraftPayload(doc, actual, original, qty, batches) {
  const code = qty > 0 ? actual : original
  return {
    id: doc.id, revision: doc.revision, side: 'pick', code, qty, batches: qty > 0 ? batches : [],
    ...(doc.领料类型 === '混料' ? { 原物料编号: original } : {}),
  }
}

/** 字段值仍按后台原始中文状态，发料页面仅变更显示。 */
export function issueState(doc) {
  if (doc.状态 === '已完成') return doc.完成方式 === '结单' ? '已结单' : '已完成'
  return Number(doc.已领数量合计) > 0 ? '部分发料' : '待发料'
}

// 【上线前改写】见 docs/development/上线前必验-库存批次追溯.md。
// 只在操作员确认后使用所选仓库，保留已分摊的批号，不自动选回已取消的批次。
export function issueParts(rows, qty, fallback) {
  if (round4(qty) === 0) return []
  const parts = rows.filter(r => r.checked && r.qty > 0)
    .map(r => ({ 批号: r.lot, 仓库: r.warehouse, 仓库编码: r.warehouseCode, 数量: round4(r.qty) }))
  const gap = round4(qty - parts.reduce((n,p) => n+p.数量,0))
  if (gap > 0) {
    const target = rows.find(r => r.checked && r.scanned) || rows.find(r => r.checked)
    const wh = target?.warehouse || (!rows.length && fallback?.仓库)
    if (!wh) return null
    parts.push({ 批号: target?.lot || '', 仓库: wh, 仓库编码: target?.warehouseCode || fallback?.仓库编码 || '', 数量: gap })
  }
  return parts
}

/**
 * 全部明细是否都退料 0(即"这次不做退料")。
 *
 * 用途:提交领料时,若退料全 0 就提示"这张退料单会一起作废,不产生其他入库单"。
 *
 * @param {any[]} backRows
 */
export function backIsEmpty(backRows) {
  return (Array.isArray(backRows) ? backRows : []).every((r) => round4(r?.数量) <= 0)
}

/** 数量展示:整数不带小数点,小数原样(最多 4 位) */
export function fmtQty(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return Number.isInteger(v) ? String(v) : String(round4(v))
}

/** 已勾选批次合计(透传 scanCode 的同名实现,免得两个页面各算一遍) */
export function selectedQty(batchRows) {
  return round4(selectedBatchRows(batchRows).reduce((s, b) => s + round4(b.qty), 0))
}

/**
 * 生单结果 →「要打几张纸、各打什么」。
 *
 * 🔴 2026-11-18 用户报障:「生成工单领料扫码的时候,只有组装领料自动打印,混料领料没有打印出来」。
 * 根因:后端一个工单行会出**两张**单(组装 + 混料),每张单的纸面载荷放在 `单据[i].打印` 里;
 * 而开单工作台只读了**顶层** `打印`(那是组装那张)⇒ 混料那张从来没进过打印队列。
 *
 * 口径:
 *   · 有 `单据` 数组 ⇒ **逐张**取各自的 `打印`(组装、混料都打,顺序与台账一致);
 *   · 老结构/没有 `单据`(例如只有一张单的旧返回)⇒ 退回顶层 `打印`;
 *   · 同一张单(领料单号相同)只打一次 —— 重复扫码会把同一张单再列出来;
 *   · `打印` 为 null(关掉了自动打印)⇒ 该张不打。
 *
 * @param {any} result 单个工单行的生单结果(批量接口 `/create/batch` 的 成功[i],或 `/generate` 的 data)
 * @returns {any[]} 打印载荷数组(交给 queueToPrintStation)
 */
export function printJobsOf(result) {
  const row = result || {}
  const docs = Array.isArray(row.单据) ? row.单据.filter((d) => d && d.打印) : []
  const source = docs.length ? docs.map((d) => d.打印) : (row.打印 ? [row.打印] : [])
  const seen = new Set()
  const jobs = []
  for (const p of source) {
    if (!p) continue
    const key = String(p.领料单号 || '') || (String(p.标题 || '') + '|' + String(p.二维码内容 || ''))
    if (seen.has(key)) continue
    seen.add(key)
    jobs.push(p)
  }
  return jobs
}

/**
 * 「生产领料」扫码/输入框 → 定位查询参数(工单号 + 行号 + 领料类型 + **本轮单号**)。
 *
 * 🔴 2026-11-18 用户报障:「生产领料扫混料和扫组装的二维码,都是跳到组装的单据界面,这个不对」。
 * 根因:页面拿到码只解析了「工单号 + 行号」,**第 4 段的领料标记(A=组装 / M=混料)被丢掉**,
 * 后端 locate 就按"命中整组、默认第一张=组装"打开。
 * 现在把标记一起带给后端(`kind`),扫哪张标签就打开哪张单。
 *
 * <p>🔴 2026-12-11(方案 §11.2):混料每轮一张材料出库单,纸面二维码**第 5 段是本轮单号**。
 * 扫出来要打开**那一轮**所在的单 ⇒ 这里把 {@code docNo} 一起送给后端
 * (后端先查 `wo_pick_round.领料单号` → 回台账)。**生产领料页与退料页共用这一份解析**。
 *
 * 口径:
 *   · 整段是**领料单号**(LL-…,不是 @ 码)⇒ 原样当 wo 传,后端按单号打开;
 *   · 工单码 / 领料单纸面码 ⇒ 拆出 wo / line / kind / docNo(认不出或老码没有 ⇒ 空串);
 *   · 空串 ⇒ 全空,调用方照常提示"请先扫描或输入工单号"。
 *
 * @param {string} raw 扫码枪 / 手输 / 壳里回传的原串
 * @returns {{ wo: string, line: number, kind: '组装'|'混料'|'', docNo: string }}
 */
export function locateQueryOf(raw) {
  const text = String(raw == null ? '' : raw).trim()
  if (!text) return { wo: '', line: 0, kind: '', docNo: '' }
  if (!text.includes('@')) return { wo: text, line: 0, kind: '', docNo: '' }   // 纯工单号/领料单号
  const p = parseWorkOrderCode(text)
  if (!p.ok) return { wo: text, line: 0, kind: '', docNo: '' }
  return { wo: p.wo, line: Number(p.line) || 0, kind: p.kind || '', docNo: p.docNo || '' }
}

export { makeBatchRows, autoAllocateFifo, isNonFifo, selectedBatchRows }
