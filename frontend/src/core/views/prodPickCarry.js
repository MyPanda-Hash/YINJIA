/**
 * prodPickCarry.js —— 规格书封面「引用产品信息表」时，把候选行摊成封面要写的那几格
 *
 * 【为什么单独抽出来】
 *   这段逻辑原来直接写在 RecordSheetPanels.vue 的 confirmProdPick 里（一个 6000 行的组件），
 *   于是"映射对不对"只能靠读源码、跑整个弹窗来验。抽成纯函数后：
 *     · 映射表(recordSheetConfigs.RD_SPEC_DOC.prodPick.map)与其应用口径能单测；
 *     · 2026-11-02「应用场景带不出来」这类缺陷（map 漏项）能在测试里一眼定位。
 *
 * 【三条口径，与既有 autoFillSpec 一致】
 *   ① 空值**不回填** —— 不拿空串冲掉封面已录内容（那等于丢数据）；
 *   ② 被操作/被映射的格子**只写真正有值的那些**，调用方据此报「带入 N 项」；
 *   ③ `from` 允许写成**数组**，按顺序取第一个非空 —— 用于"客户（项目）名称"这种
 *      封面一格、源表两列（客户项目名称 / 客户名称）的情形（2026-11-02 用户口径
 *      「应用场景以及其他字段不能在规格书中带入」；产品信息表里 客户名称 有值、
 *      客户项目名称 为空时，封面那格不该空着）。
 */

const norm = (v) => (v === null || v === undefined ? '' : String(v).trim())

// 占位行可能已经有序号和数据库 id。只要填过任一业务格，就不允许一键补带覆盖。
export function hasSpecMaterials(items) {
  return items.some(r => r.表区 === '物料清单' &&
    ['物料编码', '物料名称', '规格参数', '数量', '备注'].some(k => norm(r[k])))
}

/** 参照查询是模糊匹配。只取唯一的精确产品，未返回明细和真实空 BOM 分开处理。 */
export function productBomRows(candidates, code, docNo) {
  if (!norm(code)) return null
  const matches = candidates.filter(r => norm(r.产品编号) === norm(code) &&
    (!docNo || norm(r.单据编号) === docNo))
  if (matches.length !== 1) return null
  const detail = matches[0].detail
  const lines = detail?.items ?? detail?.children
  if (!Array.isArray(lines)) return null
  const rows = []
  for (const r of lines) {
    if (!norm(r.物料编号)) continue
    rows.push({
      表区: '物料清单', 序号: String(rows.length + 1),
      物料编码: norm(r.物料编号), 物料名称: String(r.物料名称 ?? ''),
      规格参数: String(r.尺寸规格 ?? ''), 数量: String(r.数量 ?? ''),
    })
  }
  return rows
}

// rowsOf(dt) 是 filter 返回的副本。改原数组，保留其他表区的行对象和相对顺序。
export function replaceSpecMaterials(items, rows) {
  items.splice(0, items.length, ...items.filter(r => r.表区 !== '物料清单'), ...rows)
}

/** 与 ButtonService.specSizeText 一致，按产品信息表的整体尺寸三格原样带入公差。 */
export function overallSizeText(row) {
  const size = overallDimensions(row)
  return size ? '产品整体尺寸：' + size : ''
}

function overallDimensions(row, label = name => name) {
  const parts = []
  for (const name of ['外径', '内径', '长度']) {
    const value = norm(row?.['整体' + name])
    if (value) parts.push(label(name) + ' ' + value)
  }
  return parts.join(' / ')
}

// 参照显示只翻译三格的标签，历史整串按原文显示。回填仍用原行，不把语言写进业务字段。
export function displayOverallSize(row, label) {
  return overallDimensions(row, label) || row?.产品整体尺寸 || ''
}

// 保留当前参照列在首位，让产品编号和尺寸在同一屏内可核对，不补回隐藏列。
export function assemblyProductColumns(columns) {
  const first = [columns[0], '产品编号', '产品整体尺寸'].filter(k => columns.includes(k))
  return [...new Set([...first, ...columns])]
}

// 参照弹窗与选中回填共用同一行。保留历史整串，不修改其他参照共用的缓存。
export function withOverallSize(row) {
  const size = overallDimensions(row)
  return size ? { ...row, 产品整体尺寸: size } : row
}

/**
 * 按映射项从候选行里取值。
 * @param {Record<string, any>|null} row 产品信息表的一行（键 = yj_field.label）
 * @param {string|string[]} from 来源字段名，数组时按顺序取第一个非空
 * @returns {string} 取到的值（空串表示这一项没有可用来源）
 */
export function carryValueOf(row, from) {
  const keys = Array.isArray(from) ? from : [from]
  for (const k of keys) {
    const v = norm(row?.[k])
    if (v) return v
  }
  return ''
}

/**
 * 整份映射 → 封面要写的格。只含"取到值"的项，故 `Object.keys(patch).length` 就是带入项数。
 * @param {Record<string, any>|null} row 产品信息表的一行
 * @param {Array<{from: string|string[], to?: string, compose?: Function}>|null} map 组合值为空时按 from 取值
 * @returns {Record<string, string>} { 封面数据键: 值 }
 */
export function buildCoverPatch(row, map) {
  const out = {}
  for (const m of Array.isArray(map) ? map : []) {
    const key = m?.to || (Array.isArray(m?.from) ? m.from[0] : m?.from)
    if (!key) continue
    const v = m.compose?.(row) || carryValueOf(row, m.from)
    if (v) out[key] = v
  }
  return out
}

/** 每个不同的 BOM 炭棒各占一个候选，缺号时保留产品供用户识别和补录。 */
export function moldRodCandidates(products) {
  return products.flatMap(product => {
    const lines = product.detail?.items ?? product.detail?.children
    const rods = new Map()
    for (const line of Array.isArray(lines) ? lines : []) {
      const code = norm(line?.物料编号)
      if (/^.+tb$/i.test(code) && !rods.has(code.toUpperCase())) rods.set(code.toUpperCase(), code)
    }
    return (rods.size ? [...rods.values()] : ['']).map(炭棒编号 => ({ ...product, 炭棒编号 }))
  })
}
