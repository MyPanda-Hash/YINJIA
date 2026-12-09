/**
 * selfmadeQty.js — 自制料「数量 / 总数量 / 二维码文本」的纯逻辑(2026-12-09)
 *
 * 用户口径(原话):
 *   「为当前的自制料增加填写数量子批次后面,并修改当前的二维码格式为
 *     材料名#主批次#总数量(就是所有的子批次填写的数量之和)。」
 *
 * 约定:
 *   · 一行(一个子批次)一个「数量」,**总数量 = 同一张单所有子批次数量之和**;
 *   · 二维码文本 = `材料名#主批次#总数量`,三段固定用 `#` 分隔(仓库扫码按段解析);
 *   · 数量按数据库列 `decimal(18,4)` 的精度(4 位小数)估算,显示时去掉尾零
 *     (12.5000 → 12.5,30.0000 → 30),避免二维码里出现 `12.5000` 这种噪声。
 *
 * ⚠ 录入页与查询页共用本文件:二维码格式只在这里定义一次,改口径改一处,
 *   两个页面不会各写一套漂移(守卫见 business/selfmadeQty.test.js)。
 */

/** 数量精度(与 rd_selfmade_detail.[数量] decimal(18,4) 一致) */
export const QTY_SCALE = 4

const FACTOR = 10 ** QTY_SCALE

/** 宽松取数:空/非数字 → 0(数量为空不参与合计,也不伪造别的数) */
export function qtyNumber(v) {
  if (v === null || v === undefined) return 0
  const n = Number(String(v).replace(/,/g, '').trim())
  return Number.isFinite(n) ? n : 0
}

/** 数量 → 显示/二维码文本:按 4 位小数收敛后去掉尾零(12.5000 → "12.5") */
export function fmtQty(v) {
  const n = Math.round(qtyNumber(v) * FACTOR) / FACTOR
  return String(n)
}

/** 明细行「数量」格的显示:没填过(空)显示空,不把"没记录"印成 0 */
export function qtyText(v) {
  if (v === null || v === undefined || String(v).trim() === '') return ''
  return fmtQty(v)
}

/** 总数量 = 所有子批次填写的数量之和(空行按 0 计) */
export function totalQtyOf(rows) {
  let sum = 0
  for (const r of rows || []) sum += qtyNumber(r && r['数量'])
  return Math.round(sum * FACTOR) / FACTOR
}

/**
 * 二维码内容 = `材料名#主批次#总数量`(用户口径)。
 * 材料名 / 主批次没填全时返回空串 —— 与录入页「填材料名和主批次后自动生成」一致,
 * 不生成半截码(仓库扫到缺段的码会解析失败)。
 */
export function selfmadeQrText(material, mainBatch, total) {
  const m = String(material ?? '').trim()
  const b = String(mainBatch ?? '').trim()
  if (!m || !b) return ''
  return `${m}#${b}#${fmtQty(total)}`
}
