import { buildLabel } from './semiLabel.js'

export function validFrameCount(value) {
  return /^(?:[1-9][0-9]?|100)$/.test(String(value))
}

export function frameLabels(doc, qrImage) {
  if (!validFrameCount(doc?.张数) || !doc.生产日期 || !doc.批次号 || !doc.产品编码 || !qrImage ||
      doc.二维码内容 !== doc.产品编码.trim() + '|' + doc.批次号) return []
  const label = buildLabel(doc, doc, { qrImage, at: doc.打印时间 })
  return Array.from({ length: Number(doc.张数) }, () => ({ ...label }))
}
