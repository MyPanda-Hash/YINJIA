import { PLAN_REVIEWER } from '../panel/docDefaults.js'

// 规格书的整串自带标题，计划表已有同名标签。只剥开头的标签，保留正文和公差。
export function planCellValue(panelCode, key, value) {
  if (panelCode !== 'RD_INSP_PLAN') return value
  if (key === '审核人' && !String(value ?? '').trim()) return PLAN_REVIEWER
  if (key === '产品整体尺寸' && typeof value === 'string') {
    return value.replace(/^(?:\s*产品整体尺寸\s*[:：]\s*)+/, '')
  }
  return value
}
