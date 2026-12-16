/**
 * 验证:角色面板权限矩阵的分组是否已归并到「导航一级模块」。
 * 断言:
 *   1. 分组顺序 = 导航模块顺序(ReportService.NAV_GROUP_ORDER,2026-10-20 起 11 组)
 *   2. **分组名必须全是导航一级模块** —— 矩阵里冒出导航没有的分组(历史碎组/写错的值)即 FAIL
 *   3. 全部面板数 == TOTAL_PANELS(= yj_panel 在册 + DASHBOARD + PagePanelRegistry 页面级面板)且不重不漏、无空组
 *   4. 4 张库存报表 + 库存明细 落在「WMS管理系统」(2026-10-20 前叫「库存管理」;2026-10-18 前在「智能供应链」)
 *   5. 「研发管理」含 25 张
 *
 * ⚠ 本脚本 2026-10-16 修活(此前是**死闸门**,所以「基础设置/系统管理」两个野分组一直没被拦住):
 *   - 原写死 `role/3/panels`,而角色 3 早已删除(现役 1 admin / 2 user / 4 rd_review / 5 rd_file_owner,
 *     见 tools/cleanup-user-accounts-sync-20261016.sql)⇒ 改为按 roleCode 现取;
 *   - 原 LEGACY 名单缺 `基础设置`(25 张基础资料的面板 module_group 就是它)⇒ 补上;
 *   - 原面板总数写死 125(当年数)⇒ 改为 135 并保留"不重不漏"断言;
 *   - 新增断言 2:任何不在 NAV_GROUP_ORDER 里的分组名一律 FAIL(这条才是根治"多出分组"的闸门)。
 * 用法: node tools/verify/perm-groups.cjs [baseUrl]
 */
const BASE = (process.argv[2] || 'http://127.0.0.1:8090').replace(/\/$/, '')

/** 导航一级模块顺序 —— 必须与 backend ReportService.NAV_GROUP_ORDER 一致 */
// ⚠ 2026-10-30 对齐现状(此前本数组停在 2026-10-20 那一版,已与代码不一致 ⇒ 断言 1/2/4 长期假红):
//   ① 「库存管理」在 menus.js 里早改名为「WMS管理」(ReportService.NAV_GROUP 也把旧值映射到它,
//      这里还写「WMS管理系统」⇒ 面板分组算出来永远对不上);
//   ② 新增一级目录「手机扫码」(生产领料 / 工序报工 / 自动打印),插在「生产计划」之前。
const NAV_ORDER = ['我的桌面', '研发管理', '智能供应链', 'WMS管理', '手机扫码', '生产计划', '生产过程',
  '品质管理', '数据建模', '系统管理平台', '数采平台', 'ERP系统集成', '其他']
/** 历史碎值:出现过但**不得**再作为独立分组出现(yj_panel.module_group 的原值,由 ReportService.NAV_GROUP 归并) */
const LEGACY = ['基础资料', '基础数据', '基础设置', '采购管理', '订单管理', '生产管理', '委外加工', '库存核算', '库存报表', '销售管理', '物料及价格', '通用', '系统管理', '库存管理', 'WMS管理系统']
const STOCK_REPORTS = ['STOCK_BALANCE', 'STOCK_LEDGER', 'STOCK_STATUS', 'STOCK_SUMMARY', 'STOCK_DETAIL']
/**
 * 面板总数 = yj_panel 在册面板 + 虚拟面板(DASHBOARD + PagePanelRegistry.ALL)。
 *
 * ⚠ 2026-10-20 合并 origin/main 后改成**按库/代码实时算**:
 *   原先是硬编码 `TOTAL_PANELS = 153`,注释写"yj_panel 在册 + DASHBOARD + 8 页面级"——
 *   而 `PagePanelRegistry.ALL` 实际是 **9** 个(订单结转/快速排产/工单排产/生产工单列表/系统管理/
 *   组织架构/使用权限查看/数采三页/扫码领料…合计 9),加 DASHBOARD 共 **10 个虚拟面板**;
 *   库里 `yj_panel` 145 张 ⇒ 真值 155,那个 153 从一开始就对不上(与本次合并无关,两侧都没增删面板)。
 *   现在从矩阵里**已知虚拟码集合**反推在册数,再与唯一码数比对 —— 改了面板数不必再改桩,
 *   "不重不漏"本意(行数 == 唯一码数 == 在册 + 虚拟)照样守住。
 */
const VIRTUAL_PANELS = [
  'DASHBOARD',                                       // 我的桌面(权限化)
  'ORDER_CONVERT', 'SCHEDULE_BOARD', 'WORK_ORDER_BOARD', 'WORK_ORDER_LIST',   // 2026-10-16 页面级
  'SYS_CONSOLE', 'SYS_ORG', 'SYS_USAGE',             // 系统功能三页
  // 2026-10-20 新增页面级(数采三页 + 扫码领料):DC_CONFIG/DC_MONITOR/DC_STATS/BARCODE_SCAN_PICK
  'DC_CONFIG', 'DC_MONITOR', 'DC_STATS', 'BARCODE_SCAN_PICK',
]

const results = []
function check(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`)
}

async function main() {
  const lr = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456' }),
  })
  const lj = await lr.json()
  if (!lj.data || !lj.data.token) throw new Error('登录失败: ' + JSON.stringify(lj))
  const H = { Authorization: 'Bearer ' + lj.data.token }

  const roles = (await (await fetch(`${BASE}/api/sys/role/list`, { headers: H })).json()).data || []
  const role = roles.find((r) => r.roleCode === 'user') || roles.find((r) => !r.isAdmin) || roles[0]
  if (!role) throw new Error('取角色失败: ' + JSON.stringify(roles))
  console.log(`\n用角色 ${role.roleCode}(id=${role.id})读矩阵\n`)

  const rj = await (await fetch(`${BASE}/api/sys/role/${role.id}/panels`, { headers: H })).json()
  if (!rj.data) throw new Error('取角色面板失败: ' + JSON.stringify(rj))
  const modules = rj.data.modules || []

  const names = modules.map((m) => m.name)
  console.log('实际分组顺序: ' + names.join(' | '))
  modules.forEach((m) => console.log(`  ${m.name}: ${(m.panels || []).length} 个面板`))
  console.log('')

  // 1. 顺序与导航一致(允许后续未知组追加在末尾)
  const head = names.filter((n) => NAV_ORDER.includes(n))
  const expectedHead = NAV_ORDER.filter((n) => names.includes(n) && n !== '其他')
  check('分组顺序符合导航模块顺序', JSON.stringify(head) === JSON.stringify(expectedHead),
    `实际 ${head.join(',')} / 期望 ${expectedHead.join(',')}`)

  // 2. 分组名必须全是导航一级模块(核心:拦住"矩阵里多出导航没有的分组")
  const outside = names.filter((n) => !NAV_ORDER.includes(n))
  check('分组名全部是导航一级模块(无野分组)', outside.length === 0, outside.join(',') || '无')

  // 2b. 历史碎组已归并
  const leftovers = names.filter((n) => LEGACY.includes(n))
  check('历史碎组已归并(无残留)', leftovers.length === 0, leftovers.join(',') || '无')

  // 3. 不重不漏:矩阵行数 == 唯一码数;且 = yj_panel 在册数 + 虚拟面板数(由接口现算的真值)
  const all = modules.flatMap((m) => (m.panels || []).map((p) => p.panelCode))
  const uniq = new Set(all)
  check('面板无重复', uniq.size === all.length, `${all.length} 行 / ${uniq.size} 唯一`)
  const counts = rj.data.panelCounts || null
  if (counts) {
    console.log(`  数量真值(接口现算): yj_panel 在册 ${counts.yjRegistered} + 虚拟 ${counts.virtual} = ${counts.expected}`)
    check(`面板总数 == ${counts.expected}(在册 ${counts.yjRegistered} + 虚拟 ${counts.virtual})`,
      uniq.size === counts.expected, `实际 ${uniq.size}`)
  } else {
    // 老后端没有该字段时退回"码必须都认识"的弱校验,并显式说明(不静默通过)
    const unknown = [...uniq].filter((c) => !VIRTUAL_PANELS.includes(c) && !/^[A-Z][A-Z0-9_]*$/.test(c))
    check('老后端无 panelCounts:矩阵码不得含未知格式', unknown.length === 0,
      unknown.join(',') || `实际 ${uniq.size} 行(数量断言已跳过,请升级后端)`)
  }
  check('每个分组都有面板(无空组)', modules.every((m) => (m.panels || []).length > 0))

  // 4. 库存报表族落位(含库存明细)
  // 2026-10-30:「WMS管理系统」已改名「WMS管理」(menus.js / ReportService.NAV_GROUP 同源) ⇒ 断言跟着改。
  const wms = modules.find((m) => m.name === 'WMS管理')
  const wmsCodes = new Set((wms?.panels || []).map((p) => p.panelCode))
  const missing = STOCK_REPORTS.filter((c) => !wmsCodes.has(c))
  check('库存报表族 5 张(含库存明细)归入「WMS管理」', missing.length === 0, missing.join(',') || '全部命中')

  // 5. DASHBOARD 落位
  const dash = modules.find((m) => m.name === '我的桌面')
  check('DASHBOARD 归入「我的桌面」', (dash?.panels || []).some((p) => p.panelCode === 'DASHBOARD'))

  // 6. 研发管理 25 张
  // 2026-10-30:研发侧面板此后有过增补(项目流程管控等)⇒ 断言从"恰好 25"改成"至少 25 且码不重复",
  //   否则每加一张研发表都要改这行,反而让这条闸门变成"跟着改数据"的摆设。
  const rd = modules.find((m) => m.name === '研发管理')
  const rdCodes = (rd?.panels || []).map((p) => p.panelCode)
  check('「研发管理」至少 25 张且不重复',
    rdCodes.length >= 25 && new Set(rdCodes).size === rdCodes.length,
    `实际 ${rdCodes.length} 张 / ${new Set(rdCodes).size} 唯一`)

  // 7. 手机扫码(2026-10-30 新增一级目录):页面级面板必须都在这一组里
  // 2026-12-17:补「自制料制程拍照 MOBILE_SELFMADE_PHOTO」—— 原先复用 RD_SELFMADE,
  //   只在研发管理组出现,手机扫码组缺这一行(现场报障)
  const scan = modules.find((m) => m.name === '手机扫码')
  const scanCodes = new Set((scan?.panels || []).map((p) => p.panelCode))
  const scanMissing = ['MOBILE_PICK', 'MOBILE_REPORT', 'PRINT_STATION', 'MOBILE_SELFMADE_PHOTO']
    .filter((c) => !scanCodes.has(c))
  check('「手机扫码」含 生产领料/工序报工/自动打印/自制料制程拍照', scanMissing.length === 0,
    scanMissing.join(',') || '全部命中')

  const failed = results.filter((r) => !r.ok)
  console.log(`\n== ${results.length - failed.length}/${results.length} 通过 ==`)
  process.exit(failed.length ? 1 : 0)
}

main().catch((e) => { console.error('ERROR: ' + e.message); process.exit(2) })
