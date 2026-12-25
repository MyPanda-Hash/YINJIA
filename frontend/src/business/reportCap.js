/** 工序可报量以服务端工序台账为准，比例仅用于展示，不能据此突破上道已审折算量。 */
/** 数值比较容差:报工数量是 decimal,不让二进制误差判成"超 0.0000001" */
export const CAP_EPS = 1e-8

/** 数值兜底:null/undefined/NaN 一律当 0 */
function num(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

// 输入框保留四位小数。舍去不可填的尾数，补偿减法产生的浮点误差。
function inputQty(value) {
  return Math.floor(Math.max(0, value) * 10000 + 1e-7) / 10000
}

function limits(op) {
  const plan = num(op.计划数量)
  const reported = num(op.已报工)
  // 旧接口没有累计上限时沿用可加工量，再早的接口只有计划数量。
  const avail = num(op.可加工量 ?? plan)
  const limit = num(op.报工上限 ?? avail)
  const max = inputQty(num(op.剩余可报 ?? (limit - reported)))
  return { plan, reported, avail, limit, max }
}

export function leftOf(op) {
  return op ? limits(op).max : 0
}

/** 自动填入仅覆盖计划内余量；即使已有额外流入，超产也必须由操作员主动填写。 */
export function defaultReportQty(op) {
  const { plan, reported, max } = limits(op)
  return inputQty(Math.min(plan - reported, max))
}

export function reportCapInfo(ops, opName, qty) {
  const list = Array.isArray(ops) ? ops : []
  const idx = list.findIndex((o) => String((o && o.工序) || '') === String(opName || ''))
  if (idx < 0) return null
  const op = list[idx] || {}
  const { plan, reported, avail, limit, max } = limits(op)
  const q = num(qty)
  return {
    op: String(op.工序 || ''),
    prevOp: idx > 0 ? String((list[idx - 1] && list[idx - 1].工序) || '') : '',
    // 上道原始实绩。本道可加工量和「上道已完」可能已按路线换算。
    prevReported: idx > 0 ? num(list[idx - 1]?.已报工) : null,
    isFirst: idx <= 0,
    plan,
    avail,
    limit,
    reported,
    max,
    qty: q,
    over: q > max + CAP_EPS,
    overBy: q > max + CAP_EPS ? q - max : 0,
  }
}

/**
 * 提交失败文案是否属于「超出可报上限」——新老后端文案都认,别只认一种(过渡期两边都可能出现):
 * <ul>
 *   <li>旧:`报工数量超出允许上限(本行工序[装箱]上限 1200(…),允许至 1212;已报 1100,本次 200)`</li>
 *   <li>新:`报工数量超出可报上限:本道最多可报 100,本次 200`</li>
 *   <li>前端提示:`超出本道可报量:100`</li>
 * </ul>
 */
export function isOverCapMessage(text) {
  const s = String(text || '')
  return /超出(允许|可报)上限/.test(s) || /超出本道可报量/.test(s)
}

/**
 * 把后端异常原文压成**一句人话**(非超量类失败的弹窗正文用):
 * 去掉「报工没有提交成功/报工提交失败」前缀、「请稍后重试…」尾巴,只留第一句,过长截断。
 *
 * 例:`报工没有提交成功:审核失败(工单 GD-2026-11-0012 已结案,不能报工)。请稍后重试,…`
 *   → `工单 GD-2026-11-0012 已结案,不能报工`
 */
export function conciseReportError(text, fallback = '') {
  let s = String(text || '').replace(/\s+/g, ' ').trim()
  if (!s) return String(fallback || '')
  s = s.replace(/^报工(没有)?提交(成功)?[:：]?\s*/, '')
  s = s.replace(/^报工提交失败[:：]?\s*/, '')
  s = s.replace(/^(审核|提交审批|保存)失败[:：]?\s*/, '')
  // 去掉"请稍后重试,或直接到…"这类建议(弹窗自己给一句统一的)
  s = s.replace(/[。;；]?\s*请稍后重试.*$/, '')
  // 只留第一句
  const m = s.match(/^[^。;；]*/)
  s = (m ? m[0] : s).trim()
  if (s.length > 60) s = s.slice(0, 60) + '…'
  return s || String(fallback || '')
}
