/**
 * mixRecordRows.js — 混料记录「**纸面 17 列**」的纯逻辑(2026-12-06 改版)
 *
 * <h3>用户口径(原话,2026-12-06)</h3>
 * 「打印报表的信息要按照图1的要求来,还有扫码混料是否需要对应的做修改」
 * 「现在的混料记录面版的样式和打印报表是一样的」⇒ 选①「面板改成跟纸质报表完全一样的 17 列,
 *  并且左边加单据选择的页签」。
 *
 * <h3>形态 = 纸样《成型配料记录》(YJ-QR-147)本身</h3>
 * ```
 *   序号 | 车间 | 产品编号 | 配方版本号 | 物料编号 | 物料名 | 添加比例 | 应投重量 |
 *   实投重量 | 物料批次 | 开始时间 | 结束时间 | 转速 | 配料批次号 | 物料水分 | 配料人 | 确认人
 * ```
 * 左四列(序号/车间/产品编号/配方版本号)与右七列(开始时间…确认人)在纸上是**整张单只有一格**
 * ⇒ 页面上用 `rowspan` 纵向合并;中间六列(物料编号…物料批次)一个物料一行。
 * 列名、列序、单据级/物料级的划分与打印代理(`Send-MixSheetToPrinter`)逐字一致 ——
 * 「页面上看到的就是打出来的那张纸」是本页的全部意义,任何一侧单改都会立刻对不上。
 *
 * <h3>为什么纯函数单独一个模块</h3>
 * 单据级格子的 rowspan、单元格取值(键名对不上就整列空白)、导出列序、空单兜底,
 * 全是"错一位就整张错"的东西,用 `node --test` 钉住边界;页面只做交互与请求
 * (`core/views/MixRecordList.vue`)。
 */

/**
 * 纸面 17 列(顺序 = 页面顺序 = 打印顺序 = 导出顺序)。
 *
 * - `doc: true` ⇒ **单据级列**:整张单只有一格,纵向合并到物料行数;
 * - `doc: false` ⇒ **物料级列**:一行一个值;
 * - `key` = 数据键(中文,ADR-0001:数据键永不翻译;显示层走 `tt()`);
 * - 宽度按纸样比例给,合计 ≈1254px:1523px 窗口下内容区 ≈1264px ⇒ **17 列一屏铺满、不横向滚动**
 *   (纸面本来就是"一眼看全"的东西;要横向拖才能看见右侧工艺参数,现场会以为那几格没值)。
 */
export const MIX_SHEET_COLUMNS = [
  { key: '序号', doc: true, width: 40, align: 'center' },
  { key: '车间', doc: true, width: 52, align: 'center' },
  { key: '产品编号', doc: true, width: 70, align: 'center' },
  { key: '配方版本号', doc: true, width: 52, align: 'center' },
  { key: '物料编号', doc: false, width: 78, align: 'left' },
  { key: '物料名', doc: false, width: 96, align: 'left' },
  { key: '添加比例', doc: false, width: 52, align: 'right' },
  { key: '应投重量', doc: false, width: 56, align: 'right' },
  { key: '实投重量', doc: false, width: 56, align: 'right' },
  { key: '物料批次', doc: false, width: 88, align: 'left' },
  { key: '开始时间', doc: true, width: 84, align: 'center' },
  { key: '结束时间', doc: true, width: 84, align: 'center' },
  { key: '转速', doc: true, width: 48, align: 'center' },
  { key: '配料批次号', doc: true, width: 96, align: 'center' },
  { key: '物料水分', doc: true, width: 50, align: 'center' },
  { key: '配料人', doc: true, width: 52, align: 'center' },
  { key: '确认人', doc: true, width: 52, align: 'center' },
]

/** 列宽合计(只用于算百分比)——纸面在屏幕上要**铺满整宽、不横向滚动**,所以页面上用比例而不是定宽 */
const TOTAL_WIDTH = MIX_SHEET_COLUMNS.reduce((s, c) => s + c.width, 0)

/**
 * 页面用的列契约(多了 `pct` 百分比)。
 *
 * 为什么用百分比:纸面本来就不该横向滚动 —— 左侧「单据选择」占掉 268px 后,纸面只剩 ≈1000px,
 * 定宽 1255px 会把右侧「转速 / 物料水分 / 确认人」挤出屏幕,现场会以为那几格没值。
 * 换成比例后:窗口宽就宽着铺,窗口窄就整体压窄(文字按词边界折行),**永远一屏看全 17 列**。
 * 导出 Excel 仍用 `width`(px)换算字符宽,两处不冲突。
 */
export const MIX_SHEET_PCT = MIX_SHEET_COLUMNS.map((c) => ({
  ...c,
  pct: Number(((c.width / TOTAL_WIDTH) * 100).toFixed(4)),
}))

/** 单据级列的列键(左四 + 右七),与打印代理 `$merged` 那一段同名单 */
export const DOC_CELL_KEYS = MIX_SHEET_COLUMNS.filter((c) => c.doc).map((c) => c.key)

/** 物料级列的列键(中间六列) */
export const LINE_CELL_KEYS = MIX_SHEET_COLUMNS.filter((c) => !c.doc).map((c) => c.key)

/** 数值列(导出 Excel 写成 number,别写成文本) */
const NUM_KEYS = new Set(['添加比例', '应投重量', '实投重量'])

/**
 * 数量/比例文案:去掉无意义的尾随 0(7.60000000 → 7.6),最多 4 位小数。
 * 空值给 `''` 而不是 0 —— 0 是"没投",空是"没有这一项",别混。
 *
 * @param {any} v 数值或数字文本
 * @returns {string}
 */
export function qtyText(v) {
  if (v === null || v === undefined || v === '') return ''
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v)
  return String(Math.round(n * 10000) / 10000)
}

/** 单个单元格的显示文本(空值统一给空串;数字列按 {@link qtyText} 收尾差) */
function cellOf(src, key) {
  const raw = src ? src[key] : ''
  if (raw === null || raw === undefined) return ''
  if (NUM_KEYS.has(key)) return qtyText(raw)
  return String(raw)
}

/**
 * 一张混料单(`GET /px/mix/doc` 的返回)→ 纸面视图模型。
 *
 * @param {any} sheet `/px/mix/doc` 的返回(纸面抬头 + `明细`)
 * @param {(key: string) => string} [labelOf] 表头文案转换(页面传 `tt`,测试不传 = 原样中文)
 * @returns {{
 *   title: string, code: string, heads: string[], columns: any[],
 *   docCells: {key: string, text: string}[], rowspan: number,
 *   rows: {values: string[], raw: any}[],
 *   rowCells: ({key: string, text: string, doc: boolean, align: string, rowspan?: number}|null)[][]
 * }} 视图模型。
 *
 * `rowCells` 是**页面上真正渲染的那张表**:按 17 列顺序给出每一格的文本,
 * 单据级列只在第一行出现(带 `rowspan`),其余行该位置给 `null`(不渲染 ⇒ 让上面的格子跨下来)。
 * `rows` 至少一行(明细为空时左/右那十一格也要有地方显示,纸面也不会只剩表头)。
 */
export function toSheetView(sheet, labelOf) {
  const label = typeof labelOf === 'function' ? labelOf : (k) => k
  const s = sheet || {}
  const lines = Array.isArray(s['明细']) ? s['明细'] : []
  const rows = lines.length
    ? lines.map((l) => ({ values: LINE_CELL_KEYS.map((k) => cellOf(l, k)), raw: l }))
    : [{ values: LINE_CELL_KEYS.map(() => ''), raw: null }]
  const docCells = DOC_CELL_KEYS.map((k) => ({ key: k, text: cellOf(s, k) }))
  const docText = Object.fromEntries(docCells.map((c) => [c.key, c.text]))
  // 渲染序:按 17 列原序逐格排,单据级列只在第一行出格子(带 rowspan),其余行给 null
  const rowCells = rows.map((row, ri) => MIX_SHEET_COLUMNS.map((col) => {
    if (col.doc) {
      return ri === 0
        ? { key: col.key, text: docText[col.key] || '', doc: true, align: col.align, rowspan: rows.length }
        : null
    }
    const at = LINE_CELL_KEYS.indexOf(col.key)
    return { key: col.key, text: row.values[at] || '', doc: false, align: col.align }
  }))
  return {
    title: String(s['标题'] || '成型配料记录'),
    code: String(s['文件编码'] || 'YJ-QR-147'),
    heads: MIX_SHEET_COLUMNS.map((c) => label(c.key)),
    columns: MIX_SHEET_PCT,
    docCells,
    rowspan: rows.length,
    rows,
    rowCells,
  }
}

/**
 * 导出 Excel 的二维表(**明细口径**:一个物料一行,单据级列逐行重复)。
 *
 * <p>与纸面"合并格子"不冲突:页面要的是像那张纸,导出要的是能继续筛选/透视 ——
 * 合并单元格在 Excel 里没法直接筛。
 *
 * @param {any} sheet `/px/mix/doc` 的返回
 * @param {(key: string) => string} [labelOf] 表头文案转换
 * @returns {Array<Array<any>>} 第一行表头,其后每行一个物料(明细为空时也留一行单据级数据)
 */
export function sheetAoa(sheet, labelOf) {
  const label = typeof labelOf === 'function' ? labelOf : (k) => k
  const view = toSheetView(sheet, label)
  const docText = Object.fromEntries(view.docCells.map((c) => [c.key, c.text]))
  const heads = MIX_SHEET_COLUMNS.map((c) => label(c.key))
  const aoa = [heads]
  for (const row of view.rows) {
    const lineText = Object.fromEntries(LINE_CELL_KEYS.map((k, i) => [k, row.values[i]]))
    aoa.push(MIX_SHEET_COLUMNS.map((c) => {
      const text = c.doc ? (docText[c.key] || '') : (lineText[c.key] || '')
      if (!NUM_KEYS.has(c.key)) return text
      const n = Number(text)
      return Number.isFinite(n) && text !== '' ? n : text
    }))
  }
  return aoa
}

/**
 * 左侧「单据选择」里一条的副标题(产品 / 工单 / 行数)。
 *
 * @param {any} doc `/px/mix/records` 的一张单据
 * @returns {string}
 */
export function docSubtitle(doc) {
  const d = doc || {}
  const parts = []
  if (d['产品名称']) parts.push(String(d['产品名称']))
  if (d['工单号']) parts.push(String(d['工单号']))
  if (Number(d['行数']) > 0) parts.push(`${Number(d['行数'])} 项`)
  return parts.join(' · ')
}
