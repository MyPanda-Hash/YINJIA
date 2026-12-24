// 宽为横跨纸卷的尺寸，高为沿走纸方向的单张长度。仅接受支持的尺寸。
export const LANDSCAPE = Object.freeze({ w: 100, h: 75 })
export const PORTRAIT = Object.freeze({ w: 75, h: 100 })
export const DEFAULT_LABEL_PAPER = '75x100'

// A4 仅用于多列二维码，70 × 50 仅用于成品卡。
export function labelPaperChoices(extra) {
  const choices = [DEFAULT_LABEL_PAPER, '100x75']
  if (extra === 'A4' || extra === '70x50') choices.push(extra)
  return choices
}

export function labelSize(paper) {
  return paper === '100x75' ? LANDSCAPE : PORTRAIT
}

export function labelPageCss(paper, selector) {
  const { w, h } = labelSize(paper)
  return `@page{size:${w}mm ${h}mm;margin:0}
    ${labelSheetCss(paper, selector)}`
}

// 生成固定尺寸 PDF 时只需要卡面，避免在合成图片期间污染网页的 @page。
export function labelSheetCss(paper, selector) {
  const { w, h } = labelSize(paper)
  // 驱动按设备像素取整，外盒预留 1 mm，最后一张不分页。
  return `${selector}{width:${w - 1}mm;height:${h - 1}mm;box-sizing:border-box;
      padding:3mm 2mm 2mm 3mm;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
    ${selector} + ${selector}{break-before:page;page-break-before:always}`
}
