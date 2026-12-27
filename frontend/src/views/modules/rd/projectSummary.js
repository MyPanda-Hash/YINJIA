import { fetchAllRows } from '../../../business/pagedQuery.js'
import { canPanelDo, canViewPanel } from '../../../core/auth/panelAccess.js'
import { todayStr } from '../../../core/dashboard/dateRange.js'
import { pickStages, summarizeStages } from '../../../core/progress/stageProgress.js'

export const APPLICATION = 'RD_APPROVAL'
export const PLAN = 'RD_PLAN'

const text = value => String(value ?? '').trim()
const docNo = doc => text(doc.单据编号 || doc.编号)
const lookup = value => text(value).toUpperCase()
const inactive = doc => ['已终止', '已中止'].includes(doc.单据状态)

export function summaryAccess(user) {
  const view = canViewPanel(user, APPLICATION)
  const plans = view && canViewPanel(user, PLAN)
  return {
    view, plans,
    exportable: view && canPanelDo(user, APPLICATION, 'export') && (!plans || canPanelDo(user, PLAN, 'export')),
  }
}

// 项目进度查询只返回最近 200 张。这里按两张原单的授权范围翻页，缺页或重复时不报部分合计。
async function readDocuments(query, panelCode) {
  let total
  let changed = false
  const docs = await fetchAllRows(async (pageNo, pageSize) => {
    const res = await query({ panelCode, condition: {}, pageNo, pageSize })
    total ??= Number(res.totalSize)
    if (total !== Number(res.totalSize)) changed = true
    return res
  })
  const nos = new Set(docs.map(docNo))
  return !changed && docs.length === total && nos.size === total && !nos.has('') ? docs : null
}

export async function loadProjects(user, query, listUsers) {
  const { view, plans } = summaryAccess(user)
  if (!view) return []
  const [applications, schedules, users] = await Promise.all([
    readDocuments(query, APPLICATION),
    plans ? readDocuments(query, PLAN) : [],
    listUsers(),
  ])
  if (!applications || !schedules) return null
  return projectRows(applications, schedules, users)
}

// 不把只分配了单号、还没填业务内容的草稿当成项目。保留没填项目名的历史单。
const contentFields = [
  '文档编号', '项目名称', '客户名', '客户编号', '立项背景', '机型及应用位置', '滤芯/炭棒规格或结构',
  '项目开发目标', '项目输出', '开发周期要求', '其它要求', '备注', '附件1',
]

function dateOf(doc) {
  const raw = text(doc.申请立项日期) || text(doc.单据日期)
  const m = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  return m ? [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')].join('-') : raw
}

// 新计划按立项单号关联，旧计划可按项目编号关联。编号有重名时不把同一计划重复计入不同项目。
function indexPlans(applications, plans) {
  const direct = new Map(applications.map(doc => [lookup(docNo(doc)), doc]))
  const aliases = new Map()
  const ambiguous = new Set()
  const byApplication = new Map()
  for (const doc of applications) {
    const key = lookup(doc.文档编号)
    if (key) aliases.set(key, aliases.has(key) ? null : doc)
  }
  for (const plan of plans) {
    const key = lookup(plan.文档编号)
    if (!key || plan.单据状态 === '已作废') continue
    const doc = direct.get(key) || aliases.get(key)
    if (doc === null) ambiguous.add(key)
    if (!doc) continue
    if (!byApplication.has(doc)) byApplication.set(doc, [])
    byApplication.get(doc).push(plan)
  }
  return { byApplication, ambiguous }
}

export function projectRows(applications, plans = [], users = [], today = todayStr()) {
  const names = new Map((Array.isArray(users) ? users : []).map(u => [text(u.username), text(u.realName)]))
  const person = id => names.get(text(id)) || text(id)
  const active = applications.filter(doc => doc.单据状态 !== '已作废'
    && (doc.单据状态 !== '草稿' || contentFields.some(field => text(doc[field]))))
  const { byApplication, ambiguous } = indexPlans(active, plans)
  return active.map(doc => {
    const matched = byApplication.get(doc) || []
    const stages = matched.filter(plan => !inactive(plan))
      .flatMap(plan => pickStages(plan, { includePartial: true }))
    const progress = summarizeStages(stages, inactive(doc) ? '' : today)
    return {
      立项单号: docNo(doc), 项目编号: text(doc.文档编号) || docNo(doc),
      项目名称: text(doc.项目名称), 客户名: text(doc.客户名), 客户编号: text(doc.客户编号),
      申请立项日期: dateOf(doc), 申请立项人: person(doc.申请立项人 || doc.发起人),
      立项状态: text(doc.单据状态), 项目等级: text(doc.项目等级),
      对接人: person(doc.对接人), 项目责任人: person(doc.项目责任人),
      机型及应用位置: text(doc.机型及应用位置),
      '滤芯/炭棒规格或结构': text(doc['滤芯/炭棒规格或结构']),
      开发周期要求: text(doc.开发周期要求), 项目开发目标: text(doc.项目开发目标),
      计划: matched.map(plan => ({ 单号: docNo(plan), 状态: text(plan.单据状态) })),
      计划待核: ambiguous.has(lookup(doc.文档编号)),
      阶段完成: progress.total ? progress.done + '/' + progress.total : '',
      逾期阶段: progress.overdue,
    }
  })
}

export function filterProjects(rows, { range, status, level, keyword, overdue } = {}) {
  const [from, to] = [...(range || [])].sort()
  const term = lookup(keyword)
  return rows.filter(row => {
    if (status && row.立项状态 !== status) return false
    if (level && row.项目等级 !== level) return false
    if ((from && row.申请立项日期 < from) || (to && row.申请立项日期 > to)) return false
    if (overdue && !row.逾期阶段) return false
    return !term || Object.values(row).some(value => typeof value === 'string' && lookup(value).includes(term))
      || row.计划.some(plan => lookup(plan.单号).includes(term))
  })
}

export function projectStats(rows, showPlans) {
  const stats = {
    立项申请数: rows.length,
    客户数: new Set(rows.map(r => r.客户编号 || r.客户名).filter(Boolean)).size,
    立项审批中: rows.filter(r => r.立项状态 === '审批中').length,
  }
  if (showPlans) {
    stats.实施计划数 = rows.reduce((count, row) => count + row.计划.length, 0)
    stats.阶段逾期项目数 = rows.filter(r => r.逾期阶段 > 0).length
  }
  return stats
}

export function projectColumns(showPlans) {
  return [
    ['项目编号', 160], ['项目名称', 168], ['客户名', 150], ['机型及应用位置', 175], ['立项状态', 105], ['项目责任人', 110],
    ...(showPlans ? [['阶段完成', 138], ['实施计划单号', 225]] : []),
    ['申请立项日期', 130], ['申请立项人', 110], ['项目等级', 95], ['对接人', 100],
    ['滤芯/炭棒规格或结构', 185], ['开发周期要求', 150], ['项目开发目标', 230], ['立项单号', 164],
  ]
}

// 屏幕和导出共用显示规则。单号、项目名、姓名等业务数据不翻译。
export function projectCell(row, key, tt) {
  if (key === '立项状态' || key === '项目等级') return tt(row[key])
  if (key === '实施计划单号') return row.计划.map(p => p.单号 + ' ' + tt(p.状态)).join('\n')
  if (key === '阶段完成') {
    if (row.计划待核) return tt('项目编号重复，计划待核')
    if (!row.计划.length) return tt('无实施计划')
    return row.阶段完成 + (row.逾期阶段 ? ' · ' + tt('逾期') + ' ' + row.逾期阶段 : '')
  }
  return row[key]
}
