/**
 * workOrderReplenish.js —— 生产工单「补工单」的纯逻辑(2026-12-09)。
 *
 * 【用户口径】
 *   「当前生产工单最后一个工序完成后产生的产成品入库单和当前的这个生产工单需求量不对应的时候,
 *    需要能增加一个补工单的功能,相当于新建一个工单补充这个工单量」。
 *
 * 【口径(与后端 WorkOrderReplenishService 同一份)】
 *   缺口 = 需求数量 xq_sl − 已审核入库数量 rk_sl;待补 = 缺口 − 已补产数量;
 *   补产数量必须恰好等于待补数量(本版不做半补:原单结案按「入库 + 补产 ≥ 排产」闭环,
 *   减量补会让原单提前结案)。
 *
 * 纯函数,不依赖 Vue / DOM,供生产工单页弹窗与单测共用。
 */

const EPS = 0.0001

/** 四舍五入到 4 位,与后端 roundQty/plang 数量精度一致 */
function r4(v) {
  const n = Number(v || 0)
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0
}

/**
 * 工单行的欠产缺口 = 需求数量 − 入库数量(下限 0)。
 * @param {{需求数量?:number|string, 入库数量?:number|string}} row 生产工单列表行
 */
export function replenishGap(row) {
  return Math.max(0, r4(r4(row?.['需求数量']) - r4(row?.['入库数量'])))
}

/**
 * 待补产数量 = 缺口 − 已补产数量(下限 0)。
 * @param {{缺口数量?:number|string, 已补产数量?:number|string}} info 后端 preview 回执
 */
export function replenishRemaining(info) {
  return Math.max(0, r4(r4(info?.['缺口数量']) - r4(info?.['已补产数量'])))
}

/**
 * 校验「本次补产数量」能否提交。
 *
 * @param {object|null} info 后端 preview 回执(含 可补/不可补原因/待补产数量)
 * @param {number|string} qty 用户填的数量
 * @returns {{ok:boolean, message:string}} ok=true 才允许提交;message 直接给用户看
 */
export function validateReplenishQty(info, qty) {
  if (!info) return { ok: false, message: '缺少补工单预览数据' }
  if (info['可补'] === false) {
    return { ok: false, message: String(info['不可补原因'] || '当前不能补工单') }
  }
  const q = r4(qty)
  if (!(q > 0)) return { ok: false, message: '补产数量必须大于 0' }
  const gap = r4(info['待补产数量'])
  if (Math.abs(q - gap) > EPS) {
    return { ok: false, message: `补产数量必须等于待补数量 ${gap}` }
  }
  return { ok: true, message: '' }
}
