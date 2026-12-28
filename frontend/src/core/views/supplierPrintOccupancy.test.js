/**
 * supplierPrintOccupancy.test.js — 送货单/材料码打印受「生单占用」限制 + 已完成明细只可查看不可打印(2026-12-22)
 *
 * 用户口径:
 *   「供应商打印送货单（材料码也一样，和打印送货单对齐）也要被生单占用量限制，
 *     已完成明细也不能够打印，但可以打开查看。加个占用量和已完成状态的显示。」
 *
 * 钉住:
 *   ① 后端额度与生单/选单同源:可用数量 = 金蝶未入库 − 在途占用(OrderLinePending),
 *      已完成(可用 ≤ 0,含被占用满) ⇒ 剩余可打 0;
 *   ② 送货单(无金额)、材料码(弹窗/登记/历史送货单打码)都拦截已完成明细并输出占用字段;
 *   ③ 前端单张/合单送货单、材料码、历史送货单弹窗都显示「占用数量 / 状态」,
 *      已完成行不可勾选、可查看,确认时再兜一层;
 *   ④ 历史送货单清单也带占用/已完成,「只看未打材料码」把已完成行视为不可打。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const orderPending = read('../../../../backend/src/main/java/com/yinjia/mes/service/OrderLinePending.java')
const puPrint = read('../../../../backend/src/main/java/com/yinjia/mes/service/PuPrintService.java')
const puLabel = read('../../../../backend/src/main/java/com/yinjia/mes/service/PuLabelService.java')
const portal = read('../../../../backend/src/main/java/com/yinjia/mes/service/SupplierPortalService.java')
const singlePrint = read('./PurchaseOrderPrintDialog.vue')
const mergedDialog = read('./MergedDeliveryNoteDialog.vue')
const materialLabel = read('./MaterialLabelDialog.vue')
const pickDialog = read('./MergePickDocsDialog.vue')
const deliveryPage = read('../../views/scm/SupplierDeliveryNotePrint.vue')
const deliveryLabel = read('../../views/scm/DeliveryNoteLabelDialog.vue')
const en = read('../../i18n/locales/en.js')

test('① OrderLinePending:已完成口径 = 金蝶未入库 − 在途占用 ≤ 0(与生单一致)', () => {
  assert.match(orderPending, /public static boolean isDone\(Map<String, Object> item\)/,
    '新增共用的 isDone 判定')
  assert.match(orderPending, /Double un = numOrNull\(item\.get\("金蝶未入库数量"\)\)/,
    '取金蝶未入库量')
  assert.match(orderPending, /return avail <= EPS;/, '可用数量 ≤ 0 即已完成(含被在途单占用满)')
})

test('② 送货单(无金额):额度取 min(原头寸, 可用数量) − 同版式已打印,已完成归 0', () => {
  assert.match(puPrint, /\[行未执行数量\] AS 金蝶未入库数量/, '额度行带金蝶未入库量')
  assert.match(puPrint, /OrderLinePending\.load\(jdbc, List\.of\(no\)\)/, '按订单算在途占用')
  assert.match(puPrint, /double limitBase = availObj == null \? allowed\s*\n\s*: Math\.min\(allowed, Math\.max\(0d, num\(availObj\)\)\)/,
    '额度 = min(原头寸, 可用数量)')
  assert.match(puPrint, /double remain = done \? 0d : UnitPrecision\.floorTo\(Math\.max\(0d, limitBase - printed\), nd\)/,
    '已完成归 0;否则扣同版式已打印')
  assert.match(puPrint, /row\.put\("已完成", done\)/, '额度行下已完成')
  assert.match(puPrint, /row\.put\("在途占用数量", guard\.get\("在途占用数量"\)\)/, '额度行下占用数量')
  assert.match(puPrint, /row\.put\("占用满", Boolean\.TRUE\.equals\(guard\.get\("占用满"\)\)\)/, '额度行下占用满')
  assert.match(puPrint, /if \(OrderLinePending\.isDone\(guard\)\) \{/, '登记前判已完成')
  assert.match(puPrint, /不能打印送货单\(可打开查看,不能勾选打印\)/, '服务端拦截已完成明细的提示')
  assert.match(puPrint, /生单占用/, '超限提示也写明生单占用')
})

test('③ 材料码:弹窗/登记/历史送货单打码同一口径(已完成不可打印 + 受占用/余量限制)', () => {
  assert.match(puLabel, /Map<String, OrderLinePending\.Occ> pendingByLine = OrderLinePending\.load\(jdbc, List\.of\(orderNo\)\)/,
    '材料码弹窗按订单算占用')
  assert.match(puLabel, /row\.put\("已完成", done\)/, '弹窗行下已完成')
  assert.match(puLabel, /row\.put\("在途占用数量", guard\.get\("在途占用数量"\)\)/, '弹窗行下占用数量')
  assert.match(puLabel, /row\.put\("剩余可打", done \? 0d/, '已完成行剩余可打归 0')
  assert.match(puLabel, /不能打印材料码\(可打开查看,不能勾选打印\)/, '登记时拦截已完成明细')
  // 历史送货单打码同样要判已完成 + 受可用数量/余量约束
  assert.match(puLabel, /List<Map<String, Object>> lines = jdbc\.queryForList\([\s\S]*?o\.\[行未执行数量\] AS 金蝶未入库数量/,
    '历史送货单行带金蝶未入库量')
  assert.match(puLabel, /pendingByOrder[\s\S]*?OrderLinePending\.isDone\(guard\)[\s\S]*?不能打印材料码\(可打开查看/,
    '历史送货单打码也拦截已完成明细')
  assert.match(puLabel, /送货数量 " \+ trim\(qty\)[\s\S]*?超出可打印量/, '历史送货单打码也按可用余量校验')
})

test('④ 历史送货单清单/详情:补占用数量、已完成、可打印;已完成视为不可打', () => {
  assert.match(portal, /private void decorateOrderLineGuard\(List<Map<String, Object>> lines\)/,
    '历史送货单行补充占用/已完成字段')
  assert.match(portal, /l\.put\("已完成", done\)/, '行下已完成')
  assert.match(portal, /l\.put\("在途占用数量", guard\.get\("在途占用数量"\)\)/, '行下占用数量')
  assert.match(portal, /l\.put\("可打印", !\(done > 0\)[\s\S]*?!Boolean\.TRUE\.equals\(l\.get\("已完成"\)\)/,
    '可打印 = 未打印 且 未完成')
  assert.match(portal, /!Boolean\.TRUE\.equals\(l\.get\("已打印"\)\) && !Boolean\.TRUE\.equals\(l\.get\("已完成"\)\)/,
    '组可打印也排除已完成行')
})

test('⑤ 单张送货单弹窗:显示占用数量/状态,已完成行禁选但保留查看', () => {
  assert.match(singlePrint, /:selectable="rowSelectable"/, '勾选列按可打印判定')
  assert.match(singlePrint, /function rowDone\(row\) \{\s*\n\s*return pendingOf\(row\)\.done/, '已完成走统一 pendingOf')
  assert.match(singlePrint, /function rowSelectable\(row\)[\s\S]{0,200}?return !rowDone\(row\) && limitMaxOf\(row\) > 0/,
    '无金额版式已完成/余量 0 不可勾选')
  assert.match(singlePrint, /<PurchaseQuotaColumns/, '复用打印数量列')
  assert.match(singlePrint, /<PurchaseQuotaStatus/, '复用行状态')

  assert.match(read('./PurchaseQuotaStatus.vue'), /row\.已完成/, '已完成标签')
  assert.match(singlePrint, /已完成或被占用的明细不能打印（可查看）/, '提示/兜底')
})

test('⑥ 合单送货单弹窗:显示占用/状态,已完成不可勾选但仍保留在表里', () => {
  assert.match(mergedDialog, /function rowBlocked\(row\) \{ return pendingOf\(row\)\.done \}/, '行已完成判定')
  assert.match(mergedDialog, /function rowPickable\(row\)[\s\S]{0,120}?if \(!row \|\| rowBlocked\(row\)\) return false/,
    '已完成不可勾选')
  assert.match(mergedDialog, /:disabled="!rowPickable\(row\)"/, '勾选框禁选')
  assert.match(mergedDialog, /<PurchaseQuotaColumns/, '复用打印数量列')
  assert.match(mergedDialog, /<PurchaseQuotaStatus/, '复用行状态')

  assert.match(mergedDialog, /const blocked = pickedRows\.value\.find\(rowBlocked\)/, '提交兜底拦截已完成行')
})

test('⑦ 材料码弹窗:显示占用/状态,已完成行禁选、带入不带已完成行', () => {
  assert.match(materialLabel, /function rowDone\(row\) \{\s*\n\s*return pendingOf\(row\)\.done/, '已完成判定')
  assert.match(materialLabel, /return !lockedBySource\.value && capOf\(row\) > 0 && !rowDone\(row\)/, '已完成禁选')
  assert.match(materialLabel, /<PurchaseQuotaColumns/, '复用打印数量列')
  assert.match(materialLabel, /<PurchaseQuotaStatus/, '复用行状态')

  assert.match(materialLabel, /if \(rowDone\(r\)\) \{ qtyOf\[r\.id\] = 0; continue \}/, '带入跳过已完成行')
  assert.match(materialLabel, /const v = cap > 0 \? Math\.min\(q, cap\) : 0/, '供应商/内部统一按可用余量封顶')
})

test('⑧ 历史送货单页与打码弹窗:显示占用/状态,已完成行只可查看不可打印', () => {
  assert.match(deliveryPage, /:label="tt\('占用数量'\)"/, '清单占用数量列')
  assert.match(deliveryPage, /:label="tt\('状态'\)"/, '清单状态列')
  assert.match(deliveryPage, /occupiedQtyText\(row\)/, '清单占用数量显示')
  assert.match(deliveryLabel, /const rowBlocked = \(row\) => pendingOf\(row\)\.done \|\| !!row\.占用满/, '已完成判定')
  assert.match(deliveryLabel, /const selectable = \(row\) => !row\.已打印 && !rowBlocked\(row\)/, '已完成禁选')
  assert.match(deliveryLabel, /:label="tt\('占用数量'\)"/, '弹窗占用数量列')
  assert.match(deliveryLabel, /pendingOf\(row\)\.done/, '弹窗已完成标签')
  assert.match(deliveryLabel, /已完成或被占用的明细不能打印（可查看）/, '提交兜底')
  assert.match(pickDialog, /v-if="isDelivery" :label="tt\('生单占用'\)"/, '送货单选单窗也显示占用数量')
  assert.match(pickDialog, /v-if="isDelivery" :label="tt\('状态'\)"/, '送货单选单窗也显示状态')
})

test('⑨ 新增 UI 文案有英文译名', () => {
  for (const k of [
    '已完成或被占用的明细不能打印（可查看）',
    '已完成或被生单占用的明细不能打印（可查看）',
  ]) {
    const rx = new RegExp(`'${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*'([^']*)'`)
    const m = en.match(rx)
    assert.ok(m, `en.js 缺少词条:${k}`)
    assert.ok(!/[\u4e00-\u9fa5]/.test(m[1]), `en.js 的 ${k} 译文不应含中文`)
  }
})

test('数量按业务顺序显示，提交时重新读取同一份待收余额', () => {
  const columns = read('./PurchaseQuotaColumns.vue')
  const order = ['已打印待收货', '生单占用', '已执行数量', '已退货数量', '未执行数量', '剩余可打']
  const positions = order.map(k => columns.indexOf("tt('" + k + "')"))
  assert.ok(positions.every((p, i) => p >= 0 && (!i || p > positions[i-1])))
  assert.match(puPrint, /double printed = balance\.pending\(\)/)
  assert.match(puPrint, /for \(var q : quotaRows\(no, fmt\)\)/)
  assert.match(puLabel, /WHERE h\.\[来源打印单号\]=\? AND l\.\[采购订单行id\] = \?/)
  for (const k of order) for (const lang of ['en', 'ja']) assert.ok(read('../../i18n/locales/' + lang + '.js').includes("'" + k + "':"))
})
