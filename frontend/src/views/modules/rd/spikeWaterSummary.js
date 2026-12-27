import { rowHasValue, stdLibContentOf, SPIKE_WATER_CODE } from '../../../business/labMobile.js'
import { fetchAllRows } from '../../../business/pagedQuery.js'
import { groupOf } from '../../../core/panel/recordGroup.js'
import { parseLayout } from '../../../core/panel/spikeWaterLayout.js'

const text = (value) => String(value ?? '').trim()
const caption = (s) => text(s).replace(/\\n|\\?\r?\n/g, '')
const VOLUME = '配水量（L）'
const TOTAL = '配水量合计（L）'
const HEAD = ['单据编号', '单据日期', '单据状态', '测试项目']
const COMMON = ['测试日期', '项目名称', '测试装置', '测试工位', VOLUME, '配置用水', '负责人']
const TAIL = ['备注', '手机照片']
export const PROJECT_COLUMNS = ['测试项目', '记录条数', '单据数', '负责人', TOTAL, '最近测试日期']

// 一张单内不同项目可以有不同测试日期，不能按表头日期提前排除整张单。
// 原单接口保留账号可见范围、真实单据状态及模板扩展列。分页未取全时不展示部分合计。
export async function loadSpikeDocs(query) {
  let total = 0
  const docs = await fetchAllRows(async (pageNo, pageSize) => {
    const res = await query({ panelCode: SPIKE_WATER_CODE, condition: {}, pageNo, pageSize })
    total = Number(res.totalSize)
    return res
  })
  return docs.length < total || new Set(docs.map((d) => d.单据编号 || d.编号)).size < docs.length ? null : docs
}

/** 兼容旧单 2026/10/21 11:17:34，按本地日期截取，避免时区换算。 */
function dateText(raw) {
  const value = text(raw)
  const hit = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T]|$)/)
  return hit ? [hit[1], hit[2].padStart(2, '0'), hit[3].padStart(2, '0')].join('-') : value
}

/** 一行对应一条实际填写的记录。自定义试剂、水质指标按所属项目的模板显示列名和分组。 */
export function spikeRows(docs, templates = []) {
  const layouts = new Map()
  const rows = []
  for (const doc of docs) {
    const no = text(doc.单据编号 || doc.编号)
    for (const [index, item] of (doc.detail?.items || []).entries()) {
      const { id, 项目归属, 数据记录面板, 数据记录单号, ...values } = item
      if (!rowHasValue(values) && !text(数据记录单号)) continue
      const project = text(项目归属) || groupOf(doc, '测试项目')
      if (!layouts.has(project)) {
        // 停用的模板不出现在新增候选，但历史记录仍需按原列名展示。
        const content = stdLibContentOf(templates, project)
          || templates.find((t) => text(t.item_code || t.item) === project)?.content
        const layout = parseLayout(content)
        layouts.set(project, new Map(layout.cols.map((c) => [caption(c.key), c])))
      }
      const row = {
        记录id: no + '#' + (id ?? 'row' + index),
        单据编号: no, 单据日期: dateText(doc.单据日期), 单据状态: doc.单据状态,
        数据记录面板: text(数据记录面板), 数据记录单号: text(数据记录单号),
        测试项目: project, 备注: doc.备注, 指标: Object.create(null),
      }
      for (const [key, value] of Object.entries(values)) {
        if (!text(value)) continue
        const name = key === '配水量' ? VOLUME : caption(key)
        if (COMMON.includes(name) || TAIL.includes(name)) {
          row[name] = name === '测试日期' ? dateText(value) : value
        } else {
          const col = layouts.get(project).get(name)
          const label = [caption(col?.group), caption(col?.label || key)].filter(Boolean).join(' / ')
          row.指标[label] = value
        }
      }
      row.业务日期 = row.测试日期 || row.单据日期
      rows.push(row)
    }
  }
  return rows.sort((a, b) => b.业务日期.localeCompare(a.业务日期))
}

export function filterSpikeRows(rows, { range = [], status, project, owner, keyword } = {}) {
  const [from, to] = range || []
  const term = text(keyword).toLowerCase()
  return rows.filter((row) => {
    if (status && status !== '全部' ? row.单据状态 !== status : ['已作废', '已中止'].includes(row.单据状态)) return false
    if ((from && row.业务日期 < from) || (to && row.业务日期 > to)) return false
    if (project && row.测试项目 !== project) return false
    if (owner && !text(row.负责人).toLowerCase().includes(text(owner).toLowerCase())) return false
    return !term || ['单据编号', '数据记录单号', '测试项目', '项目名称', '测试装置', '测试工位', '备注']
      .some((name) => text(row[name]).toLowerCase().includes(term))
  })
}

export function spikeColumns(rows) {
  const metrics = [...new Set(rows.flatMap((row) => Object.keys(row.指标)))]
  const link = rows.some(r => r.数据记录单号) ? ['数据记录单号'] : []
  return [
    ...HEAD.concat(link, COMMON).map((label) => ({ label, key: label })),
    ...metrics.map((label) => ({ label, key: '指标.' + label, metric: true })),
    ...TAIL.map((label) => ({ label, key: label })),
  ]
}

export function spikeCell(row, column) {
  return column.metric ? row.指标[column.label] : row[column.key]
}

const distinct = (rows, field) => [...new Set(rows.map((r) => text(r[field])).filter(Boolean))]

export function spikeStats(rows) {
  // 原单按文本存配水量，区间、说明和其他单位不能当作升数相加。
  let volume = 0
  let valid = 0
  let skipped = 0
  for (const row of rows) {
    const value = text(row[VOLUME])
    if (!value) continue
    const match = value.match(/^(\d+(?:\.\d+)?|\.\d+)\s*(?:L|升)?$/i)
    if (!match || !Number.isFinite(Number(match[1]))) { skipped++; continue }
    volume += Number(match[1])
    valid++
  }
  const owners = distinct(rows, '负责人')
  return {
    记录条数: rows.length, 单据数: distinct(rows, '单据编号').length,
    测试项目数: distinct(rows, '测试项目').length, 负责人数: owners.length,
    负责人: owners.join('、'), [TOTAL]: valid ? Number(volume.toPrecision(12)) : '—',
    未计入配水量: skipped,
  }
}

export function spikeGroups(rows) {
  const groups = new Map()
  for (const row of rows) {
    if (!groups.has(row.测试项目)) groups.set(row.测试项目, [])
    groups.get(row.测试项目).push(row)
  }
  return Array.from(groups, ([测试项目, records]) => ({
    测试项目, ...spikeStats(records), 最近测试日期: records.find((r) => r.测试日期)?.测试日期 || '',
  }))
}

/** 两个工作表使用同一批明细，勾选时重算项目汇总，避免导出未勾选的数据。 */
export function spikeExportTables(rows, tt) {
  const cols = spikeColumns(rows)
  return [
    [tt('配置明细'), [cols.map((c) => tt(c.label)), ...rows.map((row) => cols.map((c) =>
      c.key === '单据状态' ? tt(row.单据状态) : spikeCell(row, c) ?? ''))]],
    [tt('按测试项目'), [PROJECT_COLUMNS.map(tt), ...spikeGroups(rows).map((r) => PROJECT_COLUMNS.map((key) => r[key]))]],
  ]
}
