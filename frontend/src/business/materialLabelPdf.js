import { jsPDF } from 'jspdf'
import { domToPng } from 'modern-screenshot'
import { labelSheetCss, labelSize } from '../core/panel/labelPaper.js'

// 浏览器的网页打印边距、页眉页脚可能挤占标签。PDF 每页固定一张，重复整箱共享一张图。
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
    // 外盒为 (w-1) × (h-1)，其左上留白 3mm、右下 2mm，补回 1mm 后四边等宽。
    pdf.addImage(image.data, 'PNG', 0, 0, w - 1, h - 1, image.alias, 'FAST')
  }
  return pdf.output('blob')
}

// 直接复用产品标识卡 DOM，一次只挂载、渲染一张，防止批量标签占满内存。
export async function materialLabelPdf(sheets, styles, paper) {
  const holder = document.createElement('div')
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none'
  holder.setAttribute('aria-hidden', 'true')
  const css = document.createElement('style')
  css.textContent = labelSheetCss(paper, '.id-sheet') + styles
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
      return domToPng(sheet, { scale: 4, backgroundColor: '#fff', font: false })
    })
  } finally {
    holder.remove()
  }
}
