/**
 * equipUseSummary.test.js — 「设备使用汇总表」契约守卫(2026-12-02)
 *
 * 【用户口径·原话】「设备使用登记表也做一个汇总表」;确认口径 = 与「测试申请汇总表」同款。
 *
 * 【数据源取证(迁移脚本 + 面板配置实测,2026-12-02)】
 *   面板 RD_EQUIP_USE(yj_panel:mode=doc / head_table=rd_equip_use_head / line_table=rd_equip_use_detail /
 *   code_col=单据编号 / date_col=单据日期,见 tools/migrate-rd-lab-sheets.sql §3)。
 *   头字段:单据编号 / 单据日期 / 设备名称 / 备注;行字段:使用日期 / 测试项目 / 测试标准 / 使用工位 /
 *   设备状态 / 使用人 / 备注。
 *   ⚠ 它是**记录表**,没有审批状态列 ⇒ 汇总不查 yj_doc_status,也不显示「单据状态」;
 *   行里**没有起止时间**(仪器使用记录表才有「起止时间」)⇒ 算不出「时长合计」,故不设那张卡。
 *   ⚠ label ≠ 物理列名(AGENTS §5 ①):行里的「设备状态」label 带换行注释
 *   (「设备状态\n（检查管路、阀门、启动是否正常）」),物理列是「设备状态」
 *   ⇒ 列名必须从 yj_field(经 PanelRegistry)解析,禁止按 label 拼 SQL。
 *
 * 【为什么用源码断言】这条链跨 后端 service/controller + 前端页面/路由/菜单 + 真实数据库元数据;
 *   mount 端到端成本过高,而这类回归的典型形态是「有人把某段删了 / 把列序改了 / 又编了一张卡」
 *   —— 源码断言正好钉住。另外本用例**不钉菜单叶子总数**(别的会话还在加菜单,总数会被并发改动)。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

import { menuTree } from '../../../business/menus.js'

const root = new URL('../../../../../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
/** 读文件前先判存在:缺文件时报一句人话,而不是 ENOENT 把整个用例集带崩 */
function readMust(p) {
  assert.ok(existsSync(new URL(p, root)), `缺少文件: ${p}`)
  return read(p)
}

const SVC = 'backend/src/main/java/com/yinjia/mes/service/EquipUseSummaryService.java'
const PAGE = 'frontend/src/views/modules/qc/EquipUseSummary.vue'

/** 页面上必须出现的面板码与接口(面板码同时是权限真源与跳转目标) */
const PANEL_CODE = 'RD_EQUIP_USE'
const API = '/px/equipUseSummary'

/**
 * 列契约(一行一单):顺序 = 后端 SUMMARY_COLUMNS = 前端 SUMMARY_COLUMNS = 导出 Excel 表头。
 * 末列不设「面板码」:本汇总只对应一张面板,回显面板码是噪声(与测试申请汇总表的差别仅此一处)。
 */
const EXPECTED_COLUMNS = [
  '单据日期', '单据编号', '设备名称', '设备状态', '使用人', '使用记录数',
  '使用日期', '测试项目', '测试标准', '使用工位', '备注',
]

/** 汇总卡口径(全部能由现有列算出;「时长合计」算不出 ⇒ 不在列,见文件头取证) */
const EXPECTED_KPIS = ['设备使用单据数', '涉及设备数', '使用人数', '使用记录条数', '测试项目项次']

/** 取一段源码(含起止标记之间),标记找不到直接判失败(而不是静默返回空串) */
function between(text, startMark, endMark) {
  const i = text.indexOf(startMark)
  assert.ok(i >= 0, `源码里找不到标记: ${startMark}`)
  const j = text.indexOf(endMark, i + startMark.length)
  assert.ok(j > i, `源码里找不到结束标记: ${endMark}`)
  return text.slice(i + startMark.length, j)
}

/** 从一段源码里按出现顺序取出所有引号内字符串 */
const quoted = (s, q = "'") => [...s.matchAll(new RegExp(`\\${q}([^\\${q}]*)${q}`, 'g'))].map((m) => m[1])

test('① 页面存在,并且先判权限再发请求(403 会把整页当登录失效踢出去)', () => {
  const page = readMust(PAGE)
  assert.ok(page.includes('设备使用汇总表'), '页面标题/文件名口径 = 设备使用汇总表')
  assert.ok(page.includes(API), `页面调 GET ${API}`)
  assert.match(page, /request\.get\(/, '汇总查询是 GET(只读接口,带 query 参数)')
  // denied 兜底:先 canViewPanel,没有权限只显示说明、不发请求
  assert.match(page, /const denied = ref/, '要有 denied 状态(没权限只显示说明)')
  assert.ok(page.includes('v-if="denied"'), 'denied 要真的渲染出来(而不是只声明变量)')
  // 只看 load() 内部:全局搜 canViewPanel 会先命中 import 行,等于没断言(守卫测试自己也会错)
  const loadSeg = between(page, 'async function load() {', '\n}')
  const iGate = loadSeg.indexOf('if (!canView())')
  const iReq = loadSeg.indexOf('request.get(')
  assert.ok(iGate >= 0, 'load() 里要用 canViewPanel 预检面板查看权')
  assert.ok(iGate < iReq, 'canViewPanel 必须排在 request.get 之前(否则 403 先被拦截器吃掉)')
  // 报错兜底文案:接口挂了要有一句人话,不留空白页
  assert.match(page, /加载失败/, '要有「加载失败」兜底文案')
  assert.match(page, /ElMessage\.error/, '失败要提示(与相邻汇总页同款)')
})

test('② 后端只读服务:表名/列名从元数据解析,不硬编码猜列名', () => {
  const svc = readMust(SVC)
  assert.match(svc, /RD_EQUIP_USE/, '面板码 RD_EQUIP_USE 必须写在服务里')
  // 表名 = yj_panel.head_table / line_table(PanelRegistry),不在 SQL 里写死物理表名
  assert.match(svc, /PanelRegistry/, '要注入 PanelRegistry 读元数据')
  assert.ok(svc.includes('headTable()') && svc.includes('lineTable()'),
    '头/行表名取 yj_panel 的 head_table / line_table')
  assert.ok(!/FROM\s+dbo\.rd_equip_use/i.test(svc), '禁止在 SQL 里硬编码物理表名(表名来自元数据)')
  // 列名 = yj_field.col_name(经 FieldDef),并且按物理列存在性兜底
  assert.match(svc, /\.label\(\)/, '列名要从 yj_field 的 label → col_name 解析(AGENTS §5 ①)')
  assert.ok(svc.includes('sys.[columns]'), '拼 SQL 前要用 sys.columns 核实列真的存在(缺列不 500)')
  // 只读:汇总不该动业务数据
  assert.ok(!/(INSERT\s+INTO|UPDATE\s+dbo\.|DELETE\s+FROM|MERGE\s+INTO)/i.test(svc),
    'EquipUseSummaryService 必须只读(不得 INSERT/UPDATE/DELETE)')
  // 记录表不是审批单:不查 yj_doc_status、不编造状态列
  assert.ok(!/dbo\.\[?yj_doc_status/i.test(svc), '设备使用登记表是记录表,没有审批状态(不许查 yj_doc_status 当状态真源)')
})

test('③ 控制器:GET /px/equipUseSummary + requirePanelView(RD_EQUIP_USE)', () => {
  const pxCtl = readMust('backend/src/main/java/com/yinjia/mes/controller/PxController.java')
  const hits = pxCtl.match(/@GetMapping\("\/equipUseSummary"\)/g) || []
  assert.equal(hits.length, 1, 'PxController 里应有且只有一个 GET /equipUseSummary')
  const seg = between(pxCtl, '@GetMapping("/equipUseSummary")', '\n    @')
  assert.match(seg, /requirePanelView\("RD_EQUIP_USE"\)/, '权限 = 设备使用登记表的查看权(不新造页面级虚拟码)')
  assert.match(seg, /equipUseSummary/, '端点只做鉴权 + 转发,取数在 service')
  // 参数口径:from/to/device/user/keyword
  for (const k of ['from', 'to', 'device', 'user', 'keyword']) {
    assert.ok(seg.includes(k), `接口参数缺 ${k}`)
  }
})

test('④ 列契约:后端 SUMMARY_COLUMNS 与前端 SUMMARY_COLUMNS 同序同值', () => {
  const svc = readMust(SVC)
  const page = readMust(PAGE)
  const javaCols = quoted(between(svc, 'SUMMARY_COLUMNS = {', '};'), '"')
  const vueCols = quoted(between(page, 'const SUMMARY_COLUMNS = [', ']'), "'")
  assert.deepEqual(javaCols, EXPECTED_COLUMNS, '后端列序(前端/导出/测试三方同源)')
  assert.deepEqual(vueCols, javaCols, '前端列序必须与后端逐字同序 —— 改一处必须同步另一处')
})

test('⑤ 统计卡:5 项都由现有列算出,不编造「时长合计」', () => {
  const svc = readMust(SVC)
  const page = readMust(PAGE)
  for (const k of EXPECTED_KPIS) {
    assert.ok(svc.includes(k), `后端汇总口径缺 ${k}`)
    assert.ok(page.includes(k), `前端统计卡缺 ${k}`)
  }
  // 行里没有起止时间 ⇒ 时长算不出;宁可少一张卡,也不编造字段
  for (const bad of ['时长合计', '起止时间']) {
    assert.ok(!svc.includes(bad), `本面板没有可以算「${bad}」的列,不许编造`)
    assert.ok(!page.includes(bad), `本面板没有可以算「${bad}」的列,不许编造`)
  }
})

test('⑥ 页面形态:今天/本月/本年快捷区间 + 设备/使用人/关键字 + 两个视角 + 导出 Excel', () => {
  const page = readMust(PAGE)
  for (const q of ['今天', '本月', '本年', '自定义']) assert.ok(page.includes(q), `日期快捷缺 ${q}`)
  for (const f of ['设备', '使用人', '关键字']) assert.ok(page.includes(f), `检索条件缺 ${f}`)
  assert.ok(page.includes('按设备') && page.includes('按单据'), '两个视角:按设备 / 按单据(照测试申请汇总表)')
  assert.ok(page.includes('type="expand"'), '按设备表格要能展开该设备的单据')
  assert.match(page, /导出 Excel/, '要有导出 Excel')
  assert.match(page, /import\('xlsx'\)/, '导出走前端 xlsx(与相邻汇总页同一套,不新增后端导出端点)')
})

test('⑦ 点单号跳转:/panelx/list/RD_EQUIP_USE?docNo=<单号>(无查看权只提示)', () => {
  const page = readMust(PAGE)
  assert.ok(page.includes('`/panelx/list/${PANEL_CODE}`'), '跳转路径按面板码拼 /panelx/list/<panelCode>')
  assert.ok(page.includes('docNo'), '用 ?docNo=<单号> 定向打开(focus 只在当前列表内定位,跨页会落空)')
  assert.ok(!page.includes('focus:'), '不要用 focus(2026-11-20 样品进度跟踪报障根因)')
  assert.ok(page.includes('canViewPanel'), '跳转前要预检目标面板查看权(没有就只提示不跳)')
})

test('⑧ 路由/菜单/权限三点一致,且全树只有一个「设备使用汇总表」入口', () => {
  const router = readMust('frontend/src/router/index.js')
  const routeLine = between(router, "path: 'qc/equipUseSummary'", '} },')
  assert.ok(routeLine.includes('EquipUseSummary.vue'), '路由要指向新页面')
  assert.match(routeLine, /panelCode: 'RD_EQUIP_USE'/, 'meta.panelCode = 设备使用登记表面板码')

  const rd = menuTree.find((n) => n.code === 'rd')
  const lab = rd.children.find((c) => c.code === 'rdTest').children.find((c) => c.code === 'rdLab')
  const leaf = (lab.children || []).find((c) => c.code === 'rdEquipUseSummary')
  assert.ok(leaf, '「实验室使用记录表」组里要有 rdEquipUseSummary 入口')
  assert.equal(leaf.title, '设备使用汇总表')
  assert.equal(leaf.path, '/qc/equipUseSummary', '页面级视图走专用路由,不是 /panelx/list')
  assert.equal(leaf.panelCode, PANEL_CODE, '权限复用设备使用登记表(看得到这张表的人才看得到汇总)')
  // 紧跟「设备使用登记表」(同一数据源,同一面板码)—— 只钉相对位置,不钉叶子总数
  const titles = (lab.children || []).map((c) => c.title)
  assert.equal(titles.indexOf('设备使用汇总表'), titles.indexOf('设备使用登记表') + 1,
    '汇总表紧跟「设备使用登记表」')
  // 全树只允许一个入口(否则侧栏两个同名菜单)
  const all = JSON.stringify(menuTree)
  assert.equal(all.split('"rdEquipUseSummary"').length - 1, 1, '全树只允许一个 rdEquipUseSummary 入口')
  assert.equal(all.split('"设备使用汇总表"').length - 1, 1, '全树只允许一个「设备使用汇总表」菜单项')
})
