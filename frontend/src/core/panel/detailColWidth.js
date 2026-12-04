/**
 * detailColWidth.js —— 明细 / 档案表格的列宽口径(纯函数,2026-11-30)
 *
 * 【来历】列宽原先写死在 PanelxList.colW():只按**列名标签字数**推算(2 字 96、4 字 94、7 字 142…),
 *   `yj_field.width` 对明细/档案表格**完全不起作用**(报表格另有 fitColWidth 才认 width)。
 *   短字段没问题,但「多行文本」列按标签宽渲染时,长段落会被挤成一根细条 ——
 *   实测送样登记表(SAMPLE_REG)「测试周期」19 个字落在 81px 列里折成 5 行、整行高 97px。
 *
 * 【口径】(用户口径 2026-11-30:「样品检验的送样登记表表格需要能够显示多行文本」)
 *   · 普通列:保持原样(标签宽保底)—— 档案表格靠等比铺满容器,不动既有观感;
 *   · 「多行文本」列:宽 = max(标签宽, yj_field.width),封顶 {@link MULTILINE_COL_MAX}。
 *     多行文本本来就是长段落,登记宽度(160~320)正是留给它展开的;取 max 保证没配 width 的旧字段不变窄。
 *   折行本身由前端 `isMultilineField()` 的 cell-multiline 样式负责(pre-wrap),本函数只管"给多宽"。
 *
 * 【为什么不按内容量宽】明细表动辄几千行,列宽缓存每块只构建一次(archColsMap);
 *   逐格量文字宽度会把首屏拖回去。宽度交给元数据:换面板/调宽 = 改一行数据,不改代码。
 */

/** 多行文本列宽上限:再宽就挤占别的列(与报表 REPORT_COL_MAX 同量级,但明细表更保守) */
export const MULTILINE_COL_MAX = 360

/**
 * 标签宽(原 colW 的全部逻辑,逐字保留 —— 档案面板数千行靠它算等比铺满的权重)。
 * @param {object} field 明细字段(fieldDefOf 结果:{ dataType, label, dataName, width })
 */
export function labelColWidth(field) {
  if (!field) return 96
  const t = field.dataType || '文本'
  if (t === '是否') return 74
  if (t === '图片') return 56
  if (t === '小数' || t === '整数') return 104
  if (t === '日期' || t === '日期时间') return 136
  const n = field.label || field.dataName || ''
  return n.length <= 2 ? 96 : Math.min(Math.max(n.length * 16 + 30, 96), 220)
}

/**
 * 明细/档案表格单元格列宽:在标签宽基础上,**只对「多行文本」列认 yj_field.width**。
 * 其余字段类型一字不差地沿用旧口径(避免既有面板版面漂移)。
 */
export function detailColWidth(field) {
  const base = labelColWidth(field)
  if (!field || (field.dataType || '文本') !== '多行文本') return base
  const meta = Number(field.width) || 0
  if (meta <= base) return base
  return Math.min(meta, MULTILINE_COL_MAX)
}
