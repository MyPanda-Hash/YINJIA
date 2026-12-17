/**
 * 设备使用汇总表 —— 独立页面契约(2026-12-10)
 *
 * 用户口径:「为当前的设备使用增加汇总表,需要包含上述状态内容,内容至少包含上述内容,
 *   再增加单据编号、单据日期、单据状态。菜单放在当前的实验使用记录表中。」
 *
 * 本测试钉住四层契约(页面配置/取数/导出/权限),都是"改一处漏一处就静默失效"的点:
 *   · 页面 = views/modules/rd/EquipSummary.vue,路由 /rd/equipSummary,面板码 EQUIP_SUMMARY;
 *   · 表格列 = 单据编号/单据日期/单据状态 + 设备名称/使用日期/…/手机照片,顺序固定;
 *   · 行可勾选,导出时只带勾中的 记录id(不勾 = 全部);
 *   · 后端 = /px/equipSummary/summary|export,纸面导出有跨列大标题「实验室设备使用记录表」。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { menuTree } from '../../business/menus.js'

const page = readFileSync(new URL('../../views/modules/rd/EquipSummary.vue', import.meta.url), 'utf8')
const router = readFileSync(new URL('../../router/index.js', import.meta.url), 'utf8')
const menus = readFileSync(new URL('../../business/menus.js', import.meta.url), 'utf8')
const controller = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/controller/EquipSummaryController.java', import.meta.url), 'utf8')
const service = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/EquipSummaryService.java', import.meta.url), 'utf8')
const registry = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PagePanelRegistry.java', import.meta.url), 'utf8')
const perm = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PanelPermissionService.java', import.meta.url), 'utf8')

/** 用户要求的 12 列(顺序即纸面顺序) */
const WANT_COLS = [
  '单据编号', '单据日期', '单据状态', '设备名称',
  '使用日期', '测试项目', '测试标准', '使用工位', '设备状态', '使用人', '备注', '手机照片',
]

test('页面/路由/菜单三处都指向同一面板码 EQUIP_SUMMARY', () => {
  assert.match(router, /path: 'rd\/equipSummary'/, '缺 /rd/equipSummary 路由')
  assert.match(router, /views\/modules\/rd\/EquipSummary\.vue/, '路由要指向新页面')
  const routeLine = router.slice(router.indexOf("path: 'rd/equipSummary'"))
  assert.match(routeLine.slice(0, 400), /panelCode: 'EQUIP_SUMMARY'/, '路由必须带 panelCode(守卫据此拦无权限)')
  // 2026-12-10 用户口径:「不是加分类列…是增加一个(数据记录表和实验室使用记录表)这种分类」
  //   ⇒ 设备使用汇总表不再挂在「实验室使用记录表」里,而是与另两张汇总页同属
  //   「使用记录汇总表」分类(顺序:测试申请 / 设备使用 / 仪器使用)。
  assert.match(menus, /code: 'rdEquipSummary'[^\n]*path: '\/rd\/equipSummary'[^\n]*panelCode: 'EQUIP_SUMMARY'/)
  const rd = menuTree.find((n) => n.code === 'rd')
  const summary = rd.children.find((c) => c.code === 'rdTest').children.find((c) => c.code === 'rdSummary')
  assert.equal(summary?.title, '使用记录汇总表', '要有「使用记录汇总表」分类')
  assert.deepEqual((summary.children || []).map((c) => c.code),
    ['rdTestApplySummary', 'rdEquipSummary', 'rdInstrSummary', 'rdSpikeWaterSummary'], '设备使用汇总表排在分类第 2 位')
  const lab = rd.children.find((c) => c.code === 'rdTest').children.find((c) => c.code === 'rdLab')
  assert.ok(!(lab.children || []).some((c) => c.code === 'rdEquipSummary'),
    '设备使用汇总表不应再留在实验室使用记录表组内')
})

test('表格列 = 12 列且顺序一致(含用户红框的状态内容)', () => {
  const table = page.slice(page.indexOf('<el-table ref="tableRef"'), page.indexOf('</el-table>'))
  assert.ok(table.length > 0, '没找到记录表')
  let last = -1
  for (const col of WANT_COLS) {
    // 设备状态是两行表头(template #header),其余是 :label
    const at = col === '设备状态'
      ? table.indexOf("tt('设备状态')")
      : table.indexOf(`:label="tt('${col}')"`)
    assert.ok(at > 0, `缺列「${col}」`)
    assert.ok(at > last, `列「${col}」顺序不对(应按用户表样从左到右)`)
    last = at
  }
  // 状态列要有颜色标签;单据编号要能跳回登记表
  assert.match(table, /statusTag\(row\['单据状态'\]\)/, '单据状态要显示为标签')
  assert.match(table, /openDoc\(row\['单据编号'\]\)/, '单据编号要能点开原单')
  assert.match(table, /（检查管路、阀门、启动是否正常）/, '设备状态表头要带纸面检查项说明')
  assert.match(page, /el-pagination/, '行多时要有分页')
})

test('筛选/状态口径:设备 + 使用人 + 单据状态 + 关键字;默认不含废单', () => {
  assert.match(page, /v-model="status"/, '要有单据状态筛选')
  assert.match(page, /单据状态: status\.value/, '查询请求要带单据状态')
  assert.match(page, /STATUS_OPTIONS/, '状态选项要集中定义')
  assert.match(service, /单据状态 IN \(N'草稿', N'审批中', N'已审核'\)/, '默认排除已作废/已中止')
  assert.match(service, /WHEN ISNULL\(ds\.canceled, 'N'\) = 'Y' THEN N'已作废'/, '状态真源优先级')
  assert.match(service, /FROM dbo\.yj_doc_status s/, '状态必须查 yj_doc_status')
  assert.match(service, /s\.panel_code = N'RD_EQUIP_USE'/, '状态行按设备使用登记表面板码取')
})

test('行可勾选:导出只带勾中的 记录id,不勾 = 全部', () => {
  assert.match(page, /<el-table-column type="selection"/, '缺勾选列')
  assert.match(page, /@selection-change="onSelection"/, '缺勾选变化处理')
  assert.match(page, /row-key="记录id"/, '行键必须是记录 id(否则勾选跨页会错行)')
  assert.match(page, /reserve-selection/, '跨页勾选要保留选择')
  assert.match(page, /const picked = selectedRows\.value\.map\(\(r\) => r\['记录id'\]\)/, '导出要取勾中的记录 id')
  assert.match(page, /if \(picked\.length\) body\['记录id'\] = picked/, '勾选非空时导出请求要带 记录id')
  assert.match(page, /async function load\(\)[\s\S]{0,600}clearSelection\(\)/, '查询前置要清勾选')
})

test('后端:两个端点 + 页面级面板权限 + 导出词', () => {
  assert.match(controller, /@PostMapping\("\/summary"\)/, '缺 /summary')
  assert.match(controller, /@PostMapping\("\/export"\)/, '缺 /export')
  assert.match(controller, /requirePanelView\(PagePanelRegistry\.EQUIP_SUMMARY\)/, '取数要校验页面查看权')
  assert.match(controller, /requireButton\(PagePanelRegistry\.EQUIP_SUMMARY, "导出"\)/, '导出要校验「导出」词')
  assert.match(registry, /public static final String EQUIP_SUMMARY = "EQUIP_SUMMARY"/, '面板码未登记')
  assert.match(registry, /new PagePanelDef\(EQUIP_SUMMARY, "设备使用汇总表", "研发管理"/, '面板定义/分组未登记')
  assert.match(perm, /EQUIP_SUMMARY \+ "\|导出"[^\n]*"export"/, '按钮导出词未映射')
})

test('取数口径:明细×表头、设备/明细优先、作废过滤、日期 ISDATE 兜底', () => {
  assert.match(service, /FROM dbo\.rd_equip_use_detail d/, '行表来源')
  assert.match(service, /JOIN dbo\.rd_equip_use_head h ON h\.\[单据编号\] = d\.\[单据编号\]/, '头表关联')
  assert.match(service, /ISNULL\(d\.asp_cancel, N'N'\) <> N'Y'/, '行作废过滤')
  assert.match(service, /ISNULL\(h\.asp_cancel, N'N'\) <> N'Y'/, '头作废过滤')
  assert.match(service, /NULLIF\(LTRIM\(RTRIM\(d\.\[设备名称\]\)\)/, '设备名优先取明细行')
  assert.match(service, /NULLIF\(LTRIM\(RTRIM\(d\.\[使用日期\]\)\)/, '日期优先取明细使用日期')
  assert.match(service, /ISDATE\(/, 'nvarchar 日期要用 ISDATE 兜底')
  // 12 列常量顺序 = 用户表样(只取数组字面量本身)
  const colsAt = service.indexOf('public static final String[] COLS')
  const colsSeg = service.slice(colsAt, service.indexOf('};', colsAt))
  assert.deepEqual([...colsSeg.matchAll(/"([^"]+)"/g)].map((m) => m[1]), WANT_COLS)
})

test('导出纸面版式:跨列大标题 + 表头 + 记录行,支持只导所选', () => {
  assert.match(service, /实验室设备使用记录表/, '缺纸面大标题')
  assert.match(service, /addMergedRegion\(new CellRangeAddress\(0, 0, 0, COLS\.length - 1\)\)/, '大标题要跨全部列合并')
  assert.match(service, /for \(int i = 0; i < COLS\.length; i\+\+\) \{[\s\S]{0,120}c\.setCellValue\(headerOf\(i\)\)/, '表头按 COLS 顺序(设备状态补检查项说明)')
  assert.match(service, /pickedIds\(body\)/, '导出要识别勾选行')
  assert.match(service, /picked\.contains\(idOf\(/, '按勾选过滤行')
  assert.match(service, /out\.add\(r\)/, '按勾选过滤行')
  assert.match(service, /setLandscape\(true\)/, '纸面横向(A4 一页宽)')
})
