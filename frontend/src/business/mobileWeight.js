// 只在称重和发料界面换算。订单、批次分配、库存与金蝶仍使用存货档案单位。
const powers = new Map([
  ['g', -3], ['克', -3], ['mg', -6], ['毫克', -6],
  ['kg', 0], ['kgs', 0], ['公斤', 0], ['千克', 0], ['t', 3], ['吨', 3],
])
const power = unit => powers.get(String(unit ?? '').trim().toLowerCase())
export const isGram = unit => power(unit) === -3
export const kgPerUnit = unit => 10 ** (power(unit) ?? 0)
export const weightUnit = unit => power(unit) == null ? unit : 'kg'

// 原数量有四位小数。先按原精度转成整数再移动小数点，避免 12049.1444 g 显示成 12.0491 kg。
export function displayWeight(qty, unit) {
  const value = Number(qty)
  if (!Number.isFinite(value)) return 0
  return Math.round(value * 1e4) / 10 ** (4 - (power(unit) ?? 0))
}

export function fmtWeight(qty, unit) {
  return displayWeight(qty, unit).toFixed(4 - (power(unit) ?? 0)).replace(/\.?0+$/, '')
}

export function sourceWeight(qty, unit) {
  if (qty == null || qty === '' || !Number.isFinite(Number(qty))) return undefined
  return Math.round(Number(qty) * 10 ** (4 - (power(unit) ?? 0))) / 1e4
}
