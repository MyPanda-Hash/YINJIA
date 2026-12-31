import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import { labelSize, PORTRAIT } from '../core/panel/labelPaper.js'

// 与后端报表共用同一份字体。只在首次打印时加载，PDF 仅嵌入实际使用的字形。
async function loadFont() {
  const url = new URL('../../../backend/src/main/resources/fonts/NotoSansSC-Regular.ttf', import.meta.url)
  const response = await fetch(url)
  if (!response.ok) throw new Error('Label font unavailable')
  const blob = await response.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.readAsDataURL(blob)
  })
}

let font
export async function materialLabelPdf(cards, fields, codeFor, paper, orderRoll) {
  font ??= await loadFont()
  return assembleLabelPdf(cards, fields, codeFor, paper, font, orderRoll)
}

// 合并同一行相邻的黑块，四边保留四个模块的静区。直接画实心矩形，避免图片插值。
function drawQr(pdf, modules, x, y, size) {
  const step = size / (modules.size + 8)
  for (let r = 0; r < modules.size; r++) {
    for (let c = 0; c < modules.size;) {
      if (!modules.get(r, c)) { c++; continue }
      const start = c++
      while (c < modules.size && modules.get(r, c)) c++
      pdf.rect(x + (start + 4) * step, y + (r + 4) * step, (c - start) * step, step, null)
    }
  }
  pdf.fill()
}

function layout(pdf, rows, width, height) {
  for (const pt of [9.5, 9, 8, 7, 6]) {
    pdf.setFontSize(pt)
    const step = pt * 25.4 / 72 * 1.2
    const lines = rows.map(({ value, offset }) => {
      const parts = ['']
      for (const ch of value) {
        const i = parts.length - 1
        if (pdf.getTextWidth(parts[i] + ch) > width - offset - 2) parts.push(ch)
        else parts[i] += ch
      }
      return parts
    })
    const spare = height - lines.reduce((sum, line) => sum + 4.5 + (line.length - 1) * step, 0)
    if (spare >= 0) return { pt, step, lines, gap: spare / (rows.length + 1) }
  }
  throw new Error('Label content exceeds paper size')
}

export function assembleLabelPdf(cards, fields, codeFor, paper, ttf, orderRoll) {
  if (!cards.length) throw new Error('No labels')
  const rotate = orderRoll === true && paper === '100x75'
  const { w, h } = rotate ? PORTRAIT : labelSize(paper)
  const format = [w, h]
  const landscape = w > h
  const orientation = landscape ? 'l' : 'p'
  const pdf = new jsPDF({ unit: 'mm', format, orientation, compress: true, putOnlyUsedFonts: true })
  // 采购订单横向只旋转原竖卡，按纸宽等比缩放居中。PDF 原点在左下，平移量用点。
  const s = w / h
  const matrix = rotate && new pdf.Matrix(0, -s, s, 0, 0, (h + w * s) / 2 * pdf.internal.scaleFactor)
  pdf.viewerPreferences({ PrintScaling: landscape ? 'None' : 'AppDefault', PickTrayByPDFSize: true })
  pdf.addFileToVFS('Label.ttf', ttf)
  pdf.addFont('Label.ttf', 'Label', 'normal')
  pdf.setFont('Label').setFillColor(0).setTextColor(0).setDrawColor(0)
  const glyph = pdf.getFont().metadata.characterToGlyph
  if (!glyph) throw new Error('Invalid label font')
  const codes = new Map()
  // 延用原 97% 卡框。竖版允许阅读器按驱动可打印区域适配，
  // 首列右移 3 mm，二维码上移 4 mm，保持字号和二维码尺寸。
  const left = 3 * 0.97 + w * 0.015
  const top = 3 * 0.97 + h * 0.015
  const x = left + (landscape ? 3 : 6)
  const right = w - left - 3 - (landscape ? 25 : 0)
  const height = h - 2 * (top + 3) - (landscape ? 0 : 29)
  function drawCard(card) {
    pdf.setLineWidth(0.35).rect(left, top, w - left * 2, h - top * 2)
    pdf.setFontSize(10).setLineWidth(0.25)
    const rows = fields.map(([key, name = key]) => {
      const label = name + '：'
      const value = String(card[key] ?? '').replace(/[\r\n\t ]+/g, ' ').trim()
      for (const ch of label + value) {
        if (!pdf.getFont().metadata.characterToGlyph(ch.codePointAt(0))) throw new Error('Missing glyph in ' + key)
      }
      return { label, value, offset: pdf.getTextWidth(label) }
    })
    const { pt, step, lines, gap } = layout(pdf, rows, right - x, height)
    let y = top + 3
    rows.forEach(({ label, offset }, i) => {
      y += gap + 3.5
      pdf.setFontSize(pt)
      lines[i].forEach((line, j) => {
        if (j) y += step
        if (line) pdf.text(line, x + offset + 1, y)
      })
      pdf.setFontSize(10).text(label, x, y)
      y += 1
      pdf.line(x + offset, y, right, y)
    })
    const code = codeFor(card)
    if (!codes.has(code)) codes.set(code, QRCode.create(code, { errorCorrectionLevel: 'M' }).modules)
    drawQr(pdf, codes.get(code), w - left - 26, h - top - (landscape ? 26 : 30), 23)
  }
  for (const [index, card] of cards.entries()) {
    if (index) pdf.addPage(format, orientation)
    if (!matrix) {
      drawCard(card)
      continue
    }
    pdf.saveGraphicsState()
    try {
      pdf.setCurrentTransformationMatrix(matrix)
      drawCard(card)
    } finally {
      pdf.restoreGraphicsState()
    }
  }
  return pdf.output('blob')
}
