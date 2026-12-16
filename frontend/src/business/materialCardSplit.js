/**
 * materialCardSplit.js — 材料码卡「张数/零头」的唯一口径(2026-12-15 从 MaterialLabelDialog 抽出)
 *
 * <p>为什么抽出来:「打印材料码」弹窗与「历史送货单打印」页都要算
 * **张数 = ⌊数量 ÷ 每箱⌋ + (零头 > 0 ? 1 : 0)**、最后一张印零头数量
 * (2026-11-11 用户口径「打印份数还是通过 打印数量/每箱数量 计算出来,零头箱也根据计算带出」)。
 * 两处各写一份,迟早一边改了另一边没改 —— 纸面张数就会对不上。
 *
 * <p>⚠ 全箱数**向下**取整(不满一箱算零头,不四舍五入);每箱数量 0/空 ⇒ 不出卡拆分
 * (历史单没填每箱数量时,调用方自行回退"一张卡印整批")。
 */

/** 整箱数 = ⌊数量 ÷ 每箱⌋(向下取整) */
export function fullBoxes(qty, box) {
  if (!(box > 0)) return 0
  return Math.floor(qty / box + 1e-9)
}

/** 零头箱里的数量(不足一箱的余数;0 = 正好整箱) */
export function remainderQty(qty, box) {
  const b = fullBoxes(qty, box)
  return Math.round((qty - b * box) * 10000) / 10000
}

/** 这一行要出几张卡 / 零头多少 */
export function cardsOfQty(qty, box) {
  const full = fullBoxes(qty, box)
  const rem = remainderQty(qty, box)
  return { full, rem, cards: full + (rem > 0 ? 1 : 0) }
}

/**
 * 出纸卡片:把「一行 = 一个物料/一个批次」摊成打印层要的卡面数组。
 *
 * <p>卡面「数量」印**每箱数量**,零头那张印零头数量(见 {@link cardsOfQty});
 * 每箱数量没填(≤0)⇒ 退回"一张卡印整批"的老行为。
 *
 * @param {Array}  lines 行(物料编码/规格型号/批次号/打印数量/每箱数量)
 * @param {object} head  头(采购订单号/供应商/生产日期;缺省用空串)
 * @returns {Array} printProductCards 的行
 */
export function deliveryLabelCards(lines, head) {
  const h = head || {}
  const out = []
  for (const l of Array.isArray(lines) ? lines : []) {
    const qty = Number(l['打印数量'] || 0) || 0
    const box = Number(l['每箱数量'] || 0) || 0
    const base = {
      编码: l['物料编码'],
      规格: l['规格型号'] || '',
      批次: l['批次号'] || h['批次号'] || '',
      订单编号: l['采购订单号'] || h['采购订单号'] || '',
      供应商名称: h['供应商'] || '',
      生产日期: h['生产日期'] || '',
      每箱数量: box,
    }
    if (!(box > 0)) { out.push({ ...base, 数量: qty }); continue }
    const { full, rem } = cardsOfQty(qty, box)
    for (let i = 0; i < full; i++) out.push({ ...base, 数量: box })   // 整箱:每张印每箱数量
    if (rem > 0) out.push({ ...base, 数量: rem })                     // 零头箱:单独一张,印零头数量
  }
  return out
}
