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

test('② 查单:模糊 + 日期段 + 「只看未打材料码」', () => {
  assert.match(page, /tt\('搜索送货单号 \/ 采购订单号'\)/, '按送货单号/采购订单号搜')
  assert.match(page, /tt\('只看未打材料码'\)/, '勾选「只看未打材料码」(勾上 = 只看还没打过的)')
  assert.match(api, /onlyUnlabeled/, '过滤参数传到后端')
  assert.match(portal, /if \(onlyUnlabeled\) \{[\s\S]*?NOT EXISTS \(SELECT 1 FROM bd_pu_label b WHERE b\.\[来源打印单号\] = h\.\[单据编号\]/,
    '「未打」判据 = 该送货单没有存活的材料码记录(来源打印单号)')
  assert.match(portal, /h\.\[打印版式\] = N'无金额'/, '只列送货单(无金额打印记录)')
  assert.match(portal, /ISNULL\(h\.\[供应商编码\],N''\) = \?/, '供应商会话按登录态编码收口')
})

test('③ 选中(可多张):头 + 行 + 已打材料码记录,canPrint 决定按钮', () => {
  assert.match(api, /getDeliveryNote\(docNo\)[\s\S]*?\/supplier\/portal\/deliveryNote'/, '详情接口')
  assert.match(portal, /out\.put\("canPrint", labels\.isEmpty\(\)\)/, 'canPrint = 还没打过材料码')
  // 多选后:按钮的可用性看"所选里还有几张没打过"(打过的那几张连行输入都禁用)
  assert.match(page, /const printableNotes = computed\(\(\) => notes\.value\.filter\(\(n\) => n\.canPrint\)\)/,
    '所选里可打的 = canPrint 的那几张')
  assert.match(page, /:disabled="!printableNotes\.length"/, '全都打过就置灰')
  assert.match(page, /printableNotes\.length \? tt\('打印材料码'\) : tt\('已打过材料码'\)/, '按钮文字改成"已打过材料码"')
})

test('④ 打码:数量取送货数量、只填每箱数量、落库带来源打印单号', () => {
  assert.match(page, /lines\.push\(\{ 送货单号: l\['来源送货单号'\], 采购订单行id: l\.lineId, 每箱数量: box \}\)/,
    '只传 送货单号 + 行 id + 每箱数量(数量不让前端改)')
  assert.match(page, /printDeliveryLabels\(\{[\s\S]{0,200}?docNos: todo\.map\(\(n\) => n\.docNo\)/,
    '一批送货单一次提交(docNos)')
  assert.match(label, /ISNULL\(\[打印数量\],0\) AS 送货数量[\s\S]*?FROM bl_pu_print WHERE \[单据编号\] IN/,
    '数量真源 = 送货单行(可多张:IN 一批单号)')
  assert.match(label, /\[来源打印单号\]/, '落库带来源打印单号(打印材料码那边才看得见这回占位)')
  assert.match(label, /String batch = batchService\.nextBatchNo\(str\(line\.get\("物料编码"\)\)\)/,
    '批次号按物料现取(与生单共用号池)')
  assert.match(label, /请填写每箱数量\(必填\)/, '每箱数量必填')
})

test('⑤ 一批送货单:各自只许打一次(整批一个事务,作废后可重来)', () => {
  // 2026-12-15 第二轮「合单后的一批单要可以一起打印材料码」⇒ 服务端 printFromDeliveries 整批入口
  assert.match(label, /public Map<String, Object> printFromDeliveries\(List<String> deliveryNos/,
    '整批入口:printFromDeliveries(一批送货单)')
  assert.match(label, /WHERE \[来源打印单号\] = \? AND ISNULL\(asp_cancel,'N'\) <> 'Y'/,
    '每张单各自判重(按来源打印单号,只算存活)')
  assert.match(label, /该送货单已经打过材料码,不能重复打印/, '重复打直接拒')
  assert.match(label, /if \(!"无金额"\.equals\(str\(head\.get\("fmt"\)\)\)\)/, '只认送货单(无金额)')
  // 作废:走同一个 /px/puLabel/void(供应商会话已放行),作废后 canPrint 会回到 true
  assert.match(page, /request\.post\('\/px\/puLabel\/void', \{ docNo: row\['单据编号'\] \}\)/, '作废按钮走既有材料码作废接口')
  assert.match(page, /await refreshNotes\(\)/, '作废后重新取所选单据(canPrint 复位)')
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
