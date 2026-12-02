/**
 * mixRecordRows.js — 混料记录「**单据式列表**」的纯逻辑(2026-12-02)
 *
 * <h3>用户口径(原话)</h3>
 * 「混料记录修改一下,改成单据的记录形式,和合单生单的界面一样。单据作为父行号,每个物料单独为子行。
 *  主要是对投料数量做记录。」
 *
 * <h3>形态 = 「合单生单 · 选单」弹窗那一套(金蝶式)</h3>
 * 一张混料**单据**占一组行:单据编号 / 状态 / 日期 / 工单 / 产品 / 行数 / 应投合计 / 投料合计 这些
 * **单据级列用合并单元格纵向盖住整组**(el-table 的 `span-method`),组内一行一个物料,
 * 每行各自带 行号 / 物料编号 / 物料名称 / 规格型号 / 单位 / 应投数量 / **投料数量** / 差异 / 物料批次。
 *
 * <p>为什么不把"父行"做成 el-table 的展开行(expand):展开行的父行只有一格宽度,
 * 单据编号和物料行看不到对应关系;用户要的正是"一眼看出这张单有哪些料、各投了多少"
 * —— 与 2026-11-28 客户对采购选单提的同一条口径(「一个单据,多个物料分行罗列出来」)。
 *
 * <h3>为什么纯函数单独一个模块</h3>
 * 行展开(父行 → N 个子行)、跨列合并判据、数量文案、差异口径、页脚合计、Excel 导出的列序,
 * 全是"错一位就整张错"的东西,用 `node --test` 钉住边界;页面只做交互与请求
 * (`core/views/MixRecordList.vue`)。列契约 {@link RECORD_COLUMNS} 同时是**页面列序**与
 * **导出列序**的唯一真源 —— 两处各写一份,迟早对不上。
 */

/**
 * 列契约(顺序 = 页面顺序 = 导出顺序)。
 *
 * - `doc: true` ⇒ **单据级列**:整组只有第一行出值,靠 {@link spanMethod} 纵向合并成一格;
 * - `line: true` ⇒ 物料级列:一行一个值,不合并;
 * - `key` = 数据键(中文,ADR-0001:数据键永不翻译;显示层走 `tt()`)。
 *
 * <p>宽度与列序口径(2026-12-02 实测):页面内容区在 1523px 窗口下只有 ≈1264px(左栏占 222px)。
 * 18 列硬塞进去的后果是**每列都被压到截字**(实测「PL2611180001」显示成「PL2611180…」)——
 * 一张单据式列表连父行单号都看不全,等于白改。所以本轮定稿:
 * ① **只留 16 列**(`产品编码` / `行数` 退到单据编号的悬浮提示里 —— 它们不该跟单号抢宽度);
 * ② 文字列给 `minWidth`(宽屏自动变宽),数字/短列给 `width`,最小宽度合计 ≈1264 ⇒ 窄屏刚好铺满不截关键字段;
 * ③ 列序按"必须一直看得见"排:单据 7 列 → 行号/物料编号/物料名称 → **应投数量/投料数量/差异** → 规格/单位/批次。
 *    用户口径「主要是对投料数量做记录」⇒ 投料数量排在物料名后面,不需要横向滚动就看得见。
 */
export const RECORD_COLUMNS = [
  { key: '单据编号', minWidth: 110, doc: true, align: 'left', tooltip: true },
  { key: '单据状态', width: 58, doc: true, align: 'center' },
  { key: '单据日期', width: 84, doc: true, align: 'center' },
  { key: '工单号', minWidth: 112, doc: true, align: 'left', tooltip: true },
  { key: '产品名称', minWidth: 108, doc: true, align: 'left', tooltip: true },
  { key: '应投合计', width: 74, doc: true, align: 'right' },
  { key: '投料合计', width: 74, doc: true, align: 'right' },
  { key: '行号', width: 34, line: true, align: 'center' },
  { key: '物料编号', minWidth: 96, line: true, align: 'left', tooltip: true },
  { key: '物料名称', minWidth: 122, line: true, align: 'left', tooltip: true },
  // 数量三兄弟紧跟物料名:窄屏也不必横向滚动就能看到"投了多少、差多少"
  { key: '应投数量', width: 72, line: true, align: 'right' },
  { key: '投料数量', width: 76, line: true, align: 'right' },
  { key: '差异', width: 56, line: true, align: 'right' },
  // 以下三列是补充信息(规格/单位/批次)
  { key: '规格型号', minWidth: 70, line: true, align: 'left', tooltip: true },
  { key: '单位', width: 36, line: true, align: 'center' },
  { key: '物料批次', minWidth: 74, line: true, align: 'left', tooltip: true },
]

/** 单据级列在 el-table 里的列序号(0 起):0..8 —— span-method 只合并这几列 */
export const DOC_COL_INDEXES = RECORD_COLUMNS
  .map((c, i) => (c.doc ? i : -1))
  .filter((i) => i >= 0)

/** 数值列(导出 Excel 时写成 number,别写成文本;前端排序/求和也按它们) */
const NUM_KEYS = new Set(['行数', '应投合计', '投料合计', '应投数量', '投料数量', '差异'])

/**
 * 单据的唯一分组键。
 *
 * @param {any} doc 后端 `/px/mix/records` 的一张单据
 * @returns {string} 优先用服务端下发的 `分组键`(草稿是 `D|工单号#行号`,已保存是 `N|单号`),
 *   老客户端/老接口没给就按同一套约定现拼 —— 与后端 `MixScanService.RECORD_GKEY` 逐字同口径。
 */
export function docKeyOf(doc) {
  const k = String(doc?.['分组键'] || '').trim()
  if (k) return k
  const no = String(doc?.['单据编号'] || '').trim()
  if (no) return `N|${no}`
  return `D|${String(doc?.['工单号'] || '').trim()}#${Number(doc?.['工单行号']) || 0}`
}

/**
 * 后端单据数组 → el-table 的行(一张单拆成 N 行,组内第一行带 `__span = N`,其余 0)。
 *
 * @param {any[]} docs 后端 `list`(每张单含 `明细`)
 * @returns {any[]} 行数组,每行 `{ __key, __doc, __line, __span }`
 */
export function toRecordRows(docs) {
  const out = []
  for (const doc of Array.isArray(docs) ? docs : []) {
    if (!doc) continue
    const key = docKeyOf(doc)
    const lines = Array.isArray(doc['明细']) ? doc['明细'] : []
    if (!lines.length) {
      // 理论上服务端每张单都有物料行;真遇到空单也留一行(否则这张单在列表里凭空消失)
      out.push({ __key: `${key}#--`, __doc: doc, __line: null, __span: 1 })
      continue
    }
    lines.forEach((line, i) => {
      out.push({ __key: `${key}#${i}`, __doc: doc, __line: line, __span: i === 0 ? lines.length : 0 })
    })
  }
  return out
}

/**
 * 合并单元格判据(口径同 `MergePickDocsDialog.spanMethod`)。
 *
 * @param {{ row: any, columnIndex: number }} ctx el-table 的 span-method 入参
 * @returns {{rowspan:number,colspan:number}|undefined} 单据级列返回合并跨度,其余列不合并
 */
export function spanMethod({ row, columnIndex }) {
  if (!DOC_COL_INDEXES.includes(columnIndex)) return undefined
  const n = Number(row?.__span || 0)
  return n > 0 ? { rowspan: n, colspan: 1 } : { rowspan: 0, colspan: 0 }
}

/**
 * 数量文案:去掉无意义的尾随 0(7.60000000 → 7.6),最多 4 位小数(与库里 decimal(18,8)、
 * 扫码混料落库口径一致)。空值给 `''` 而不是 0 —— 0 是"没投",空是"没有这一项",别混。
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

/**
 * 「差异」= 投料数量 − 应投数量(正=多投,负=少投)。
 *
 * @param {any} should 应投数量
 * @param {any} actual 投料数量
 * @returns {{ text: string, kind: 'over'|'under'|'ok' }} kind 只用于着色,不改数字
 */
export function diffOf(should, actual) {
  const a = Number(should)
  const b = Number(actual)
  const d = Math.round(((Number.isFinite(b) ? b : 0) - (Number.isFinite(a) ? a : 0)) * 10000) / 10000
  if (Math.abs(d) <= 1e-9) return { text: '0', kind: 'ok' }
  return { text: `${d > 0 ? '+' : ''}${qtyText(d)}`, kind: d > 0 ? 'over' : 'under' }
}

/**
 * 一个单元格的显示文本(单据级列读 `__doc`,物料级列读 `__line`,`差异` 是算出来的)。
 *
 * @param {any} row {@link toRecordRows} 的一行
 * @param {{ key: string, doc?: boolean, line?: boolean }} col {@link RECORD_COLUMNS} 的一列
 * @returns {string}
 */
export function cellText(row, col) {
  const src = col?.doc ? row?.__doc : row?.__line
  if (!src) return ''
  if (col.key === '差异') return diffOf(row?.__line?.['应投数量'], row?.__line?.['投料数量']).text
  const raw = src[col.key]
  if (NUM_KEYS.has(col.key)) return qtyText(raw)
  return raw === null || raw === undefined ? '' : String(raw)
}

/**
 * 页脚合计:**当前页**的单据数 / 物料行数 / 应投 / 投料。
 *
 * <p>为什么只算本页:列表按**单据**分页(服务端),跨页的整段合计要再跑一条 SQL;
 * 本页合计的用途是"这一屏投了多少",而"这个查询条件一共多少"由页脚的
 * 「共 N 张单」(服务端 totalSize)回答 —— 两个数各司其职,不混成一个。
 *
 * @param {any[]} docs 后端 `list`
 * @returns {{ docs:number, lines:number, 应投合计:number, 投料合计:number }}
 */
export function pageSums(docs) {
  const arr = Array.isArray(docs) ? docs : []
  let lines = 0
  let should = 0
  let actual = 0
  for (const d of arr) {
    const ls = Array.isArray(d?.['明细']) ? d['明细'] : []
    lines += ls.length
    for (const l of ls) {
      const a = Number(l?.['应投数量'])
      const b = Number(l?.['投料数量'])
      if (Number.isFinite(a)) should += a
      if (Number.isFinite(b)) actual += b
    }
  }
  return {
    docs: arr.length,
    lines,
    // 累加会带出二进制尾差(0.1+0.2=0.30000000000000004)⇒ 统一收到 4 位
    应投合计: Math.round(should * 10000) / 10000,
    投料合计: Math.round(actual * 10000) / 10000,
  }
}

/**
 * 导出 Excel 的二维表(**明细口径**:一个物料一行,单据级列逐行重复)。
 *
 * <p>为什么不导成"合并单元格"的样子:Excel 里合并单元格只适合看,不适合再筛选/透视;
 * 一张单多个物料时,重复单号才是能直接拿去继续用的形态(与页面"合并显示"并不冲突 ——
 * 页面要的是可读性,导出要的是可用性)。
 *
 * @param {any[]} docs 后端 `list`
 * @param {(key: string) => string} [labelOf] 表头文案转换(页面传 `tt`,测试不传 = 原样中文)
 * @returns {Array<Array<any>>} 第一行表头,其后每行一个物料
 */
export function recordAoa(docs, labelOf) {
  const label = typeof labelOf === 'function' ? labelOf : (k) => k
  const aoa = [RECORD_COLUMNS.map((c) => label(c.key))]
  for (const row of toRecordRows(docs)) {
    aoa.push(RECORD_COLUMNS.map((c) => {
      const text = cellText(row, c)
      if (!NUM_KEYS.has(c.key)) return text
      const n = Number(text)
      return Number.isFinite(n) ? n : text
    }))
  }
  return aoa
}
