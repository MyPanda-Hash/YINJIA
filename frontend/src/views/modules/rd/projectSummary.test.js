import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  APPLICATION, PLAN, filterProjects, loadProjects, projectCell, projectColumns, projectRows, projectStats, summaryAccess,
} from './projectSummary.js'
import { menuTree, flatMenus } from '../../../business/menus.js'
import { applyMenuOverrides, flattenMenuNodes, pickVisibleTree } from '../../../business/menuOverrides.js'
import en from '../../../i18n/locales/en.js'
import ja from '../../../i18n/locales/ja.js'

const day = '2026-12-26'
const sample = {
  单据编号: 'LXA-1', 文档编号: 'DEV-1', 项目名称: 'A芯', 客户名: '甲公司', 客户编号: 'KH-1',
  申请立项人: '甲', 申请立项日期: '2026/1/4', 立项背景: '试制', 单据状态: '已归档',
  项目等级: '一级', 项目责任人: 'person', 对接人: 'former',
}
const users = [{ username: 'person', realName: '陈工' }]
const plan = {
  单据编号: 'LXB-1', 文档编号: 'LXA-1', 单据状态: '已归档',
  阶段1_计划完成: '2026-12-01', 阶段1_实际完成: '2026-12-02',
  阶段2_计划完成: '2026-12-25', 阶段3_计划完成: '2026-12-26',
}
const identity = s => s

test('从旧版完整菜单快照合并后仍在项目管理下，且尊重新入口的自定义显隐', () => {
  const legacy = flattenMenuNodes(menuTree).filter(node => node.menuCode !== 'rdProjectSummary')
  const tree = applyMenuOverrides(menuTree, legacy)
  const project = tree.find(node => node.code === 'rd').children.find(node => node.code === 'rdProject')
  assert.deepEqual(project.children.map(n => n.code), ['rdApproval', 'rdPlan', 'rdProgress', 'rdFlow', 'rdProjectSummary'])
  const configured = [...legacy, { menuCode: 'rdProjectSummary', parentCode: 'rdProject', hidden: true }]
  assert.ok(!flatMenus(pickVisibleTree(applyMenuOverrides(menuTree, configured))).some(n => n.code === 'rdProjectSummary'))
  const route = readFileSync(new URL('../../../router/index.js', import.meta.url), 'utf8')
  assert.match(route, /path: 'rd\/projectSummary'.*ProjectSummary.vue.*panelCode: 'RD_APPROVAL'/)
})

test('立项无权不取数据，实施计划无权不查询、不显示、不汇总，导出须有所有来源权限', async () => {
  const view = { visiblePanels: [APPLICATION], panelPerms: { RD_APPROVAL: 'view,export' } }
  const both = { ...view, visiblePanels: [APPLICATION, PLAN] }
  const calls = []
  const query = async ({ panelCode }) => {
    calls.push(panelCode)
    return { totalSize: 1, list: [panelCode === APPLICATION ? sample : plan] }
  }
  const denied = () => assert.fail('不得请求未授权数据')
  assert.deepEqual(await loadProjects({ visiblePanels: [PLAN, 'PROJECT_FLOW'] }, denied, denied), [])
  const rows = await loadProjects(view, query, () => users)
  assert.deepEqual(calls, [APPLICATION])
  assert.equal(rows[0].计划.length, 0)
  assert.equal(projectStats(rows, false).实施计划数, undefined)
  assert.ok(!projectColumns(false).some(([label]) => label === '实施计划单号' || label === '阶段完成'))
  assert.deepEqual(summaryAccess(view), { view: true, plans: false, exportable: true })
  assert.equal(summaryAccess(both).exportable, false)
  assert.equal(summaryAccess({ ...both, panelPerms: { ...both.panelPerms, RD_PLAN: 'view,export' } }).exportable, true)
  assert.equal(summaryAccess({ isAdmin: true }).exportable, true)
  assert.equal((await loadProjects(both, query, () => users))[0].计划.length, 1)
  assert.deepEqual(calls, [APPLICATION, APPLICATION, PLAN])
})

test('跨页取全，查不到完整页或翻页重复则拒绝发布部分合计', async () => {
  const user = { visiblePanels: [APPLICATION] }
  const projects = Array.from({ length: 504 }, (_, n) => ({ 单据编号: 'A-' + n, 项目名称: '项目' + n }))
  const pages = []
  const got = await loadProjects(user, async ({ pageNo, pageSize }) => {
    pages.push(pageNo)
    return { totalSize: projects.length, list: projects.slice((pageNo - 1) * pageSize, pageNo * pageSize) }
  }, () => [])
  assert.deepEqual(pages, [1, 2])
  assert.equal(got.length, 504)
  assert.equal(got.at(-1).项目编号, 'A-503')
  assert.equal(await loadProjects(user, ({ pageNo }) => ({
    totalSize: pageNo === 1 ? 504 : 505, list: pageNo === 1 ? projects.slice(0, 500) : projects.slice(500),
  }), () => []), null)
  for (const list of [[sample], [sample, sample], [sample, {}]]) {
    assert.equal(await loadProjects(user, () => ({ totalSize: 2, list }), () => []), null)
  }
})

test('已填写未送审也可见，排除空白草稿、作废单，旧单名称保持空白，日期优先取申请日', () => {
  const draft = { 编号: 'LXA-2', 单据状态: '草稿', 单据日期: day, 申请立项人: '姓名' }
  const rows = projectRows([draft, { ...sample, 单据状态: '已作废' },
    { ...draft, 编号: 'LXA-3', 机型及应用位置: '旧机型' }, sample], [], users, day)
  assert.deepEqual(rows.map(row => row.项目编号), ['LXA-3', 'DEV-1'])
  assert.equal(rows[0].项目名称, '')
  assert.equal(rows[0].申请立项日期, day)
  assert.equal(rows[1].申请立项日期, '2026-01-04')
  assert.equal(rows[1].项目责任人, '陈工')
  assert.equal(rows[1].对接人, 'former')
  assert.equal(projectCell(rows[0], '阶段完成', identity), '无实施计划')
})

test('单号和项目编号分别关联新旧计划，一张立项只占一行，日期单独填写也计阶段', () => {
  const old = { 单据编号: 'LXB-2', 文档编号: ' dev-1 ', 单据状态: '审批中', 阶段1_责任人: '陈工' }
  const rows = projectRows([sample], [plan, old,
    { ...plan, 单据编号: 'LXB-3', 单据状态: '已作废' },
    { ...plan, 单据编号: 'LXB-4', 单据状态: '已终止' },
    { ...plan, 单据编号: 'LXB-5', 文档编号: '' },
  ], users, day)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].阶段完成, '1/4')
  assert.equal(rows[0].逾期阶段, 1)
  assert.equal(projectCell(rows[0], '阶段完成', identity), '1/4 · 逾期 1')
  assert.equal(projectCell(rows[0], '实施计划单号', identity), 'LXB-1 已归档\nLXB-2 审批中\nLXB-4 已终止')
  assert.deepEqual(projectStats(rows, true), { 立项申请数: 1, 客户数: 1, 立项审批中: 0, 实施计划数: 3, 阶段逾期项目数: 1 })
})

test('同号不串项目，直接指向单号的计划优先，歧义旧单提示核对', () => {
  const other = { ...sample, 单据编号: 'LXA-2', 项目名称: '另一立项' }
  const rows = projectRows([sample, other], [plan, { ...plan, 单据编号: 'LXB-2', 文档编号: 'DEV-1' }], users, day)
  assert.deepEqual(rows.map(row => row.计划.length), [1, 0])
  assert.equal(projectCell(rows[1], '阶段完成', identity), '项目编号重复，计划待核')
  assert.equal(projectStats(rows, true).实施计划数, 1)
  assert.equal(projectStats(rows, true).客户数, 1)
})

test('日期闭区间、等级、状态、计划单号、人员和逾期联合过滤后统计与明细一致', () => {
  const other = { ...sample, 单据编号: 'LXA-2', 文档编号: 'DEV-2', 单据状态: '审批中',
    项目等级: '二级', 项目责任人: '', 申请立项日期: day }
  const rows = projectRows([sample, other], [plan], users, day)
  assert.deepEqual(filterProjects(rows, { range: [day, day], level: '二级', status: '审批中' }), [rows[1]])
  assert.deepEqual(filterProjects(rows, { range: [day, '2026-01-04'] }), rows)
  for (const keyword of ['dev-1', ' 陈工 ', 'LXB-1']) {
    assert.deepEqual(filterProjects(rows, { keyword }), [rows[0]])
  }
  assert.deepEqual(filterProjects(rows, { overdue: true }), [rows[0]])
  assert.equal(projectStats(filterProjects(rows, { keyword: 'dev-2' }), true).立项审批中, 1)
})

test('项目汇总表中英文、日文资源齐全，业务名称不翻译', () => {
  const rows = projectRows([sample], [plan], users, day)
  const vue = readFileSync(new URL('./ProjectSummary.vue', import.meta.url), 'utf8')
  const labels = [...vue.matchAll(/tt\('([^']+)'\)/g)].map(m => m[1])
  labels.push(...projectColumns(true).map(([key]) => key), ...Object.keys(projectStats(rows, true)),
    '无实施计划', '逾期', '项目编号重复，计划待核', '一级', '二级', '三级', '四级')
  for (const lang of [en, ja]) {
    for (const key of labels) assert.ok(lang.biz[key], '缺少译名 ' + key)
    const tt = key => lang.biz[key]
    assert.equal(projectCell(rows[0], '项目名称', tt), sample.项目名称)
    assert.equal(projectCell(rows[0], '项目责任人', tt), '陈工')
    assert.equal(projectCell(rows[0], '立项状态', tt), tt('已归档'))
  }
})
