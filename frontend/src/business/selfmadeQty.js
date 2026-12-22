/** 历史子批次数量只供查询、导出。新标签在打印时单独称重。 */
/** 数量精度(与 rd_selfmade_detail.[数量] decimal(18,4) 一致) */
export const QTY_SCALE = 4

const FACTOR = 10 ** QTY_SCALE

/** 宽松取数:空/非数字 → 0(数量为空不参与合计,也不伪造别的数) */
export function qtyNumber(v) {
  if (v === null || v === undefined) return 0
  const n = Number(String(v).replace(/,/g, '').trim())
  return Number.isFinite(n) ? n : 0
}

/** 历史数量显示时按 4 位小数收敛后去掉尾零(12.5000 → "12.5") */
export function fmtQty(v) {
  const n = Math.round(qtyNumber(v) * FACTOR) / FACTOR
  return String(n)
}

/** 明细行「数量」格的显示:没填过(空)显示空,不把"没记录"印成 0 */
export function qtyText(v) {
  if (v === null || v === undefined || String(v).trim() === '') return ''
  return fmtQty(v)
}

/** 沿用 decimal(18,4) 的范围，直接规范字符串，避免大数舍入或把错输入默认为零。 */
export function printWeight(value) {
  const raw = String(value ?? '').trim()
  if (!/^\d{1,14}(?:\.\d{1,4})?$/.test(raw) || !/[1-9]/.test(raw)) return ''
  const [whole, fraction = ''] = raw.split('.')
  const decimals = fraction.replace(/0+$/, '')
  return whole.replace(/^0+(?=\d)/, '') + (decimals ? '.' + decimals : '')
}

/** 仅最后两个 # 是分隔符。材料名里的 # 原样印在卡面并写入二维码。 */
export function selfmadeQrText(material, mainBatch, weight) {
  const m = String(material ?? '').trim()
  const b = String(mainBatch ?? '').trim()
  const qty = printWeight(weight)
  if (!m || !b || !qty || b.includes('#')) return ''
  return `${m}#${b}#${qty}`
}

/** 破碎料2##260925#800 → 破碎料2# / 260925 / 800。其他码型仍由原解析器处理。 */
export function selfmadeQrParts(text) {
  if (!text.includes('#') || text.includes('@') || text.includes('|')) return null
  const end = text.lastIndexOf('#')
  const start = text.lastIndexOf('#', end - 1)
  if (start <= 0) return null
  const code = text.slice(0, start).trim()
  const batch = text.slice(start + 1, end).trim()
  const weight = printWeight(text.slice(end + 1))
  return code && batch && weight ? [code, batch, weight] : null
}
