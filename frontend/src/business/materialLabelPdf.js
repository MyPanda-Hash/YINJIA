import { jsPDF } from 'jspdf'
import { domToCanvas } from 'modern-screenshot'
import { labelSheetCss, labelSize } from '../core/panel/labelPaper.js'

// 保持驱动识别的纸长和纸宽，只把原卡面按 97% 居中，打印对话框保持实际大小。
const PRINT_SCALE = 0.97

// 热敏机对灰阶做抖动时细笔画容易断点。高分辨率下先将黑白卡面二值化。
async function thermalPng(sheet) {
  const canvas = await domToCanvas(sheet, { scale: 6, backgroundColor: '#fff', font: false })
  const ctx = canvas.getContext('2d')
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const { data } = pixels
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = data[i] < 160 ? 0 : 255
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas.toDataURL('image/png')
}

// PDF 每页固定一张，重复整箱共享一张图。
export async function assembleLabelPdf(sheets, paper, render) {
  if (!sheets.length) throw new Error('No labels')
  const { w, h } = labelSize(paper)
  const format = [w, h]
  const orientation = w > h ? 'l' : 'p'
  const pdf = new jsPDF({ unit: 'mm', format, orientation, compress: true })
  pdf.viewerPreferences({ PrintScaling: 'None', PickTrayByPDFSize: true })
  const images = new Map()
  for (const [i, html] of sheets.entries()) {
    let image = images.get(html)
    if (!image) {
      image = { data: await render(html), alias: 'card-' + i }
      images.set(html, image)
    }
    if (i) pdf.addPage(format, orientation)
    // 原外盒左上留白 3mm、右下 2mm，连同右下预留的 1mm 一起等比缩放。
    pdf.addImage(image.data, 'PNG', w * (1 - PRINT_SCALE) / 2, h * (1 - PRINT_SCALE) / 2,
      (w - 1) * PRINT_SCALE, (h - 1) * PRINT_SCALE, image.alias, 'FAST')
  }
  return pdf.output('blob')
}

// 直接复用产品标识卡 DOM，一次只挂载、渲染一张，防止批量标签占满内存。
export async function materialLabelPdf(sheets, styles, paper) {
  const holder = document.createElement('div')
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none'
  holder.setAttribute('aria-hidden', 'true')
  const css = document.createElement('style')
  css.textContent = labelSheetCss(paper, '.id-sheet') + styles + `
    .id-sheet .card { color:#000 }
    .id-sheet .lb, .id-sheet .v { font-weight:700 }`
  const slot = document.createElement('div')
  holder.append(css, slot)
  document.body.appendChild(holder)
  try {
    return await assembleLabelPdf(sheets, paper, async html => {
      slot.innerHTML = html
      const sheet = slot.firstElementChild
      await sheet.querySelector('img').decode()
      // 长名称、规格先换行，再缩小值区字号，仍放不下时禁止输出被裁的标签。
      const card = sheet.querySelector('.card')
      const fits = () => card.scrollHeight <= card.clientHeight && card.scrollWidth <= card.clientWidth
      for (const size of [2.6, 2.4, 2.2]) {
        if (fits()) break
        for (const value of card.querySelectorAll('.v')) value.style.fontSize = size + 'mm'
      }
      if (!fits()) throw new Error('Label content exceeds paper size')
      return thermalPng(sheet)
    })
  } finally {
    holder.remove()
  }
}
