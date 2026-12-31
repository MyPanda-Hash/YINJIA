/**
 * supplierDeliveryNotePrint.test.js — 「历史送货单打印」页 + 后端的钉子(2026-12-15)
 *
 * 【用户口径】
 *   「供应商打印的时候,对应有个历史送货单打印。进入这个页面可以根据对应的送货单查找历史的送货单,
 *    然后选择对应送货单,进去可以打印对应的材料码,然后也有记录。并且这个历史送货单页面可以加一个
 *    勾选已打印材料码的过滤。」
 *   + 追问:「只能打印一次,填写每箱数量后就能打印出来,并且可以正常作废。在打印材料码那里也有占位记录」
 *     /「勾上 = 只看还没打过材料码的」
 *
 * 【钉住六件事】
 *   ① 入口:采购管理 → 供应商门户 组第二页,与「供应商采购打印」同一面板权限(供应商天然有);
 *   ② 查单:按送货单号/采购订单号模糊 + 日期段 + 「只看未打材料码」;
 *   ③ 选中一张 → 取头/行/已打材料码记录(canPrint = 还没打过);
 *   ④ 打码:数量取送货单行上的送货数量,前端只填每箱数量;落库带来源打印单号(在打印材料码那边也看得见);
 *   ⑤ 一张送货单只许打一次(服务端判重,作废后可重来);
 *   ⑥ 批次号按物料现取(yyyyMMdd-NN,与生单共用号池),作废走 /px/puLabel/void。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const page = readFileSync(new URL('../../views/scm/SupplierDeliveryNotePrint.vue', import.meta.url), 'utf8')
const api = readFileSync(new URL('../../business/supplierDeliveryNoteApi.js', import.meta.url), 'utf8')
const portal = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/SupplierPortalService.java', import.meta.url), 'utf8')
const controller = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/controller/SupplierPortalController.java', import.meta.url), 'utf8')
const label = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PuLabelService.java', import.meta.url), 'utf8')
const menus = readFileSync(new URL('../../business/menus.js', import.meta.url), 'utf8')
const panelx = readFileSync(new URL('../views/PanelxList.vue', import.meta.url), 'utf8')
const router = readFileSync(new URL('../../router/index.js', import.meta.url), 'utf8')

test('① 入口:供应商采购打印工具栏的**按钮跳转**(不占菜单,2026-12-15 第二轮)', () => {
  // 用户口径「做成一个按钮跳转的形式」⇒ 菜单里不再有这一条,入口是面板工具栏那颗按钮
  assert.ok(!/code: 'supplierDeliveryNotes'/.test(menus), '菜单里不得再有「历史送货单打印」这一条')
  assert.match(panelx, /v-if="panelCode === 'SUPPLIER_PU_ORDER'"[\s\S]{0,200}?@click\.stop="gotoSupplierDeliveryNotes"/,
    '「供应商采购打印」工具栏要有按钮跳转')
  assert.match(panelx, /function gotoSupplierDeliveryNotes\(\) \{\r?\n  router\.push\('\/scm\/supplierDeliveryNotes'\)/,
    '按钮 = router.push 到独立页')
  assert.match(router, /path: 'scm\/supplierDeliveryNotes', component: \(\) => import\('@\/views\/scm\/SupplierDeliveryNotePrint\.vue'\)/,
    '路由到独立页(不是通用面板)')
  // 页面自身给「返回供应商采购打印」
  assert.match(page, /tt\('返回供应商采购打印'\)/, '页面上有返回按钮')
  // 供应商会话的两页:守卫放行两个地址
  assert.match(router, /\[SUPPLIER_HOME, SUPPLIER_DELIVERY_HOME\]\.includes\(to\.path\)/,
    '供应商守卫放行 采购打印 + 历史送货单打印 两页')
})

test('② 查单:模糊 + 日期段 + 「只看未打材料码」(按整张送货单判)', () => {
  assert.match(page, /tt\('关键字：送货单号\/采购订单号'\)/, '按送货单号/采购订单号搜')
  assert.match(page, /tt\('只看未打材料码'\)/, '勾选「只看未打材料码」(勾上 = 只看还没打过的)')
  assert.match(api, /onlyUnlabeled/, '过滤参数传到后端')
  assert.match(portal, /h\.\[打印版式\] = N'无金额'/, '只列送货单(无金额打印记录)')
  assert.match(portal, /ISNULL\(h\.\[供应商编码\],N''\) = \?/, '供应商会话按登录态编码收口')
  // 未打口径:成组后按整张单过滤("组内任何 MP 有存活材料码 ⇒ 算已打")
  assert.match(portal, /if \(onlyUnlabeled && !Boolean\.TRUE\.equals\(g\.get\("canPrint"\)\)\) continue/,
    '「只看未打」在成组之后按整张单过滤')
  assert.match(portal, /b\.\[来源打印单号\] IN \(/, '材料码记录按这一组的所有 MP 一次取回')
})

test('③ 选单式:一张送货单占一组行、组内一行一个物料、只能选一张(2026-12-15 第四轮:弹窗里填数)', () => {
  const page = readFileSync(new URL('../../views/scm/SupplierDeliveryNotePrint.vue', import.meta.url), 'utf8')
  assert.match(page, /<el-radio v-if="row\.__first"/, '单选 radio 只在组第一行')
  assert.match(page, /function spanOf\(\{ row, columnIndex \}\)/, '单据级列纵向合并')
  assert.match(page, /if \(columnIndex <= 7\)/, '前 8 列(0..7)合并')
  // 列表不再放每箱数量/张数输入(第四轮挪进弹窗)
  assert.ok(!/el-input-number v-model="boxOf/.test(page), '列表里不该再有每箱数量输入框')
  // 选中一张单 → 打开弹窗
  assert.match(page, /<DeliveryNoteLabelDialog v-model="dialogOpen"/, '弹窗挂在页面上')
  assert.match(page, /function openDialog\(\)/, '有打开弹窗的函数')
})

test('④ 打码弹窗:批次号/生产日期整单统一、每箱数量必填(2026-12-15)', () => {
  const dlg = readFileSync(new URL('../../views/scm/DeliveryNoteLabelDialog.vue', import.meta.url), 'utf8')
  assert.match(dlg, /const batchNo = ref\(''\)/, 'batch no is one unified input')
  assert.ok(!/row\.__batch/.test(dlg), 'no per-row batch input')
  assert.ok(!/可不填/.test(dlg), 'no "optional" placeholder text')
  assert.match(dlg, /请填写每箱数量\(必填\)/, 'box qty required')
  assert.match(dlg, /请填写批次号\(必填\)/, 'batch no required')
  assert.match(dlg, /批次号: String\(batchNo\.value\)\.trim\(\),/, 'sends unified batch no')
  assert.match(dlg, /每箱数量: Number\(r\.__box\)/, 'sends box qty')
  const svc = readFileSync(
    new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PuLabelService.java', import.meta.url), 'utf8')
  assert.match(svc, /String batchIn = str\(r\.get\("批次号"\)\)/, 'backend accepts client batch no')
  assert.match(svc, /JOIN bd_pu_label h ON h\.\[单据编号\] = l\.\[单据编号\]/, 'per-line dup check (partial reprint)')
})

test('⑤ 打印记录:弹窗下面单独一块,重打/作废可点(已打印的才有)', () => {
  const dlg = readFileSync(new URL('../../views/scm/DeliveryNoteLabelDialog.vue', import.meta.url), 'utf8')
  assert.match(dlg, /这张送货单的材料码打印记录/, '记录区标题')
  assert.match(dlg, /note\.labels \|\| \[\]/, '记录来自后端 labels')
  assert.match(dlg, /async function reprint/, '重打')
  assert.match(dlg, /async function voidLabel/, '作废')
  assert.match(dlg, /已打印的行需要先作废那张打印单才能再打/, '部分补打口径写清楚')
})
test('⑥ 权限:内部账号要 SUPPLIER_PU_ORDER 查看权;供应商只看自己的单', () => {
  assert.match(controller, /private void requireDeliveryNoteView\(\)/, '控制器有统一闸门')
  assert.match(controller, /perm\.requirePanelView\(com\.yinjia\.mes\.service\.QueryService\.SUPPLIER_PANEL_CODE\)/,
    '内部账号要「供应商采购打印」面板查看权')
  assert.match(controller, /if \(code\.isEmpty\(\)\) \{[\s\S]*?供应商账号已停用/,
    '停用中的供应商账号直接拒')
  assert.match(portal, /public Map<String, Object> deliveryDetail[\s\S]*?AND ISNULL\(h\.\[供应商编码\],N''\) = \?/,
    '详情按 单号 + 供应商编码 双过滤(猜别人的单号也取不到)')
})
test('8) double click a row enters the print dialog (no purchase-order jump, 2026-12-15)', () => {
  const page = readFileSync(new URL('../../views/scm/SupplierDeliveryNotePrint.vue', import.meta.url), 'utf8')
  assert.match(page, /@row-dblclick="onRowDblClick"/, 'table has row dblclick')
  assert.match(page, /function onRowDblClick\(row\)[\s\S]*?selectByKey\(row\.gkey\)[\s\S]*?dialogOpen\.value = true/,
    'dblclick selects the note then opens the dialog')
  assert.ok(!/class="sdn-link"/.test(page), 'no more purchase-order links')
  assert.ok(!/panelx\/list\/PU_ORDER/.test(page), 'no jump to purchase order')
})
test('历史送货单初打与补打均交给所选纸型，重打请求按接口传 docNo', () => {
  const dialog = readFileSync(new URL('../../views/scm/DeliveryNoteLabelDialog.vue', import.meta.url), 'utf8')
  assert.ok(dialog.includes('<LabelPaperSelect v-model="paper"'))
  assert.ok(dialog.includes("request.post('/px/puLabel/reprint', { docNo: no, copies })"), '重打请求带份数(默认 1)')
  // 作废与重打同接口口径：后端 puLabel/void 只认 docNo（按打印单号收文档键），
  // 传「单据编号」会落成空值 ⇒ 供应商在历史送货单弹窗作废报「缺少打印单号」。
  assert.ok(dialog.includes("request.post('/px/puLabel/void', { docNo: no })"), '作废请求按接口传 docNo')
  assert.ok(!dialog.includes("request.post('/px/puLabel/void', { 单据编号: no })"), '作废不得传「单据编号」键')
  const shared = readFileSync(new URL('../ui/useMaterialLabelPrint.js', import.meta.url), 'utf8')
  const material = readFileSync(new URL('./MaterialLabelDialog.vue', import.meta.url), 'utf8')
  assert.ok(dialog.includes("useMaterialLabelPrint('material:delivery-history')"))
  assert.ok(material.includes("useMaterialLabelPrint(() => 'material:' + props.panelCode)"))
  const mainTable = material.slice(material.indexOf('<el-table ref="tableRef"'), material.indexOf('</el-table>'))
  assert.ok(mainTable.includes('<PurchaseQuotaStatus />'), '状态列须挂在主表里，否则开发版打开材料码弹窗就报错')
  for (const source of [dialog, material]) {
    assert.match(source, /\{ paper, busy, printProductCards, printSample(?:, orderRoll)? \} = useMaterialLabelPrint\(/)
    assert.match(source, /<LabelPaperSelect v-model="paper"[^>]*:on-test-print="printSample"/)
  }
  assert.ok(dialog.includes('return printProductCards(cards)'))
  assert.match(shared, /const size = paper\.value[\s\S]*engine\.printProductCards\(rows, \{\s*paper: size,[\s\S]*onPdf\(pdf, sent\)/)
  assert.equal(dialog.split('await printResult(').length, 3)
})

test('仅采购订单固定 75 × 100 纸卷，试打和下载区分纸型与卡片方向', () => {
  const shared = readFileSync(new URL('../ui/useMaterialLabelPrint.js', import.meta.url), 'utf8')
  const material = readFileSync(new URL('./MaterialLabelDialog.vue', import.meta.url), 'utf8')
  const select = readFileSync(new URL('./LabelPaperSelect.vue', import.meta.url), 'utf8')
  assert.ok(shared.includes("computed(() => toValue(scope) === 'material:PU_ORDER')"))
  assert.ok(shared.includes('...(orderRoll.value ? { orderRoll: true } : {})'))
  assert.ok(shared.includes("orderRoll.value ? '75x100' : paper.value"))
  assert.ok(shared.includes("规格: paperSize.value.replace('x', ' × ') + ' mm'"))
  assert.ok(shared.includes("download: title + '-' + sheet + (direction ? '-' + direction : '')"))
  assert.ok(material.includes(':order-roll="orderRoll"'))
  assert.ok(select.includes("id === '100x75' ? tt('横向') : tt('纵向')"))
  assert.ok(select.includes('横向只旋转卡片'))
})
