import { pieceSummary } from '../../business/semiLabel.js'

// 首打只接受本次提交且回读仍有效的完整一锅。旧版单件、漏袋、换袋或重复行一律留待人工核对。
export function verifiedBags(no, rows, total, saved, doc) {
  if (!rows.length || !total || doc?.混料单号 !== no || !doc.产品编码 ||
      saved?.混料单号 !== no || Number(saved.重量) !== total) return null
  for (const result of [saved, doc]) {
    if (!Array.isArray(result.明细) || result.明细.length !== rows.length ||
        Number(result.件数) !== rows.length || Number(result.件重合计) !== total ||
        pieceSummary(result.明细).件重合计 !== total) return null
  }
  const ids = new Set()
  const codes = new Set()
  for (const [i, row] of rows.entries()) {
    const p = doc.明细[i]
    const s = saved.明细[i]
    if (!p?.行id || p.行id !== s?.行id || ids.has(p.行id) || p.序号 !== i + 1 || p.序号 !== s.序号 ||
        !(Number(p.重量) > 0) || Number(p.重量) !== Number(row.重量) || Number(p.重量) !== Number(s.重量) ||
        !p.生产日期 || p.生产日期 !== s.生产日期 || !p.批次号 || p.批次号 !== s.批次号 ||
        p.二维码内容 !== s.二维码内容 || codes.has(p.二维码内容) || p.打印次数 > 0 || p.领料单号) return null
    const parts = String(p.二维码内容 || '').split('|')
    if (parts.length !== 4 || parts[0] !== doc.产品编码 || parts[1] !== p.批次号 ||
        Number(parts[2]) !== Number(p.重量) || parts[3] !== 'B' + row.行id) return null
    ids.add(p.行id)
    codes.add(p.二维码内容)
  }
  return doc.明细
}
