// 宽为横跨纸卷的尺寸，高为沿走纸方向的单张长度。仅接受支持的尺寸。
export const LANDSCAPE = Object.freeze({ w: 100, h: 75 })
export const PORTRAIT = Object.freeze({ w: 75, h: 100 })

export function labelSize(paper) {
  return paper === '75x100' ? PORTRAIT : LANDSCAPE
}

export function labelPageCss(paper, selector) {
  const { w, h } = labelSize(paper)
  // 驱动按设备像素取整，外盒预留 1 mm，最后一张不分页。
  return `@page{size:${w}mm ${h}mm;margin:0}
    ${selector}{width:${w - 1}mm;height:${h - 1}mm;box-sizing:border-box;
      padding:3mm 2mm 2mm 3mm;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
    ${selector} + ${selector}{break-before:page;page-break-before:always}`
}
