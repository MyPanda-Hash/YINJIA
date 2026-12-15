/**
 * supplierPrintOverRatio.test.js — 供应商打印送货单/材料码「最高超额比例」的钉子(2026-12-15)
 *
 * 用户口径:「供应商采购订单打印送货单和材料码(在供应商权限配置里面设置)只能超额打20%」
 * 钉住:
 *   ① 比例真源在「供应商权限配置」:全局默认 supplier_portal.print_over_ratio(默认 0.2)+
 *      每家供应商账号 print_over_ratio 可单独覆盖;
 *   ② 只有供应商会话的送货单(无金额)与材料码按该比例封顶,内部账号口径不变;
 *   ③ 供应商按历史送货单打材料码也要按同比例封顶,且只能打自己供应商的送货单;
 *   ④ 两个打印弹窗在限额模式下默认数量 = min(订单数量, 剩余可打),内部账号保留「不设上限」。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const portal = read('../../../../backend/src/main/java/com/yinjia/mes/service/SupplierPortalService.java')
const puPrint = read('../../../../backend/src/main/java/com/yinjia/mes/service/PuPrintService.java')
const puLabel = read('../../../../backend/src/main/java/com/yinjia/mes/service/PuLabelService.java')
const ctrl = read('../../../../backend/src/main/java/com/yinjia/mes/controller/SupplierPortalController.java')
const account = read('../../views/scm/SupplierAccount.vue')
const singlePrint = read('./PurchaseOrderPrintDialog.vue')
const mergedDialog = read('./MergedDeliveryNoteDialog.vue')
const migration = read('../../../../tools/migrate-supplier-print-over-ratio-20261215.sql')
const manifest = read('../../../../tools/db-migrations.txt')

test('① 比例真源:全局默认 20% + 每家供应商账号可覆盖', () => {
  assert.match(portal, /PRINT_OVER_RATIO_SETTING = "supplier_portal\.print_over_ratio"/)
  assert.match(portal, /PRINT_OVER_RATIO_FALLBACK = 0\.20d/, '缺省兜底 20%')
  assert.match(portal, /public Double currentSupplierPrintRatio\(\)/, '供应商会话可取得生效比例;内部账号 null')
  assert.match(portal, /print_over_ratio AS printOverRatio/, '账号列表回覆盖值')
  assert.match(portal, /body\.containsKey\("printOverRatio"\)/, '只带键才写,局部保存不清覆盖')
  assert.match(portal, /saveGlobalDateDefaults\(String dateFrom, String dateTo, Double overRatio\)/,
    '全局默认保存支持最高超额比例')
  assert.match(ctrl, /b\.get\("overRatio"\)/, '控制器 /defaults 接收 overRatio')
  assert.match(migration, /ALTER TABLE dbo\.yj_supplier_account ADD \[print_over_ratio\] decimal\(9,4\) NULL/)
  assert.match(migration, /N'supplier_portal\.print_over_ratio', N'0\.2'/, '迁移灌默认 0.2')
  assert.match(manifest, /migrate-supplier-print-over-ratio-20261215\.sql/, '迁移已登记')
})

test('② 送货单(无金额)只对供应商会话按比例封顶,内部账号不设上限', () => {
  assert.match(puPrint, /private final SupplierPortalService supplierPortal/)
  assert.match(puPrint, /boolean supplierLimit = supplierRatio != null && FMT_NO_AMOUNT\.equals\(fmt\)/, '仅供应商+无金额')
  assert.match(puPrint, /BatchService\.overAllowance\(orderQty, used, ret, ratio, nd\)/, '同一条超送公式')
  assert.match(puPrint, /超出可打印量/, '超限拒绝')
  assert.match(puPrint, /out\.put\("限额", supplierRatio != null && FMT_NO_AMOUNT\.equals\(fmt\)\)/, '额度接口下发限额标记')
  assert.match(singlePrint, /quotaMeta\.value\.limit === true|!!quota\?\.\['限额'\]/, '单张弹窗读取限额')
  assert.match(singlePrint, /供应商打印送货单最高可超额/, '单张弹窗提示供应商比例')
  assert.match(singlePrint, /打印数量不设上限/, '内部账号仍保留不设上限文案')
  assert.match(mergedDialog, /限额: !!info\.limit/, '合单弹窗按单取限额')
  assert.match(mergedDialog, /本次数量不能超过「可打印余量」|供应商打印送货单最高可超额/, '合单弹窗提示比例')
  assert.match(mergedDialog, /打印数量不设上限/, '内部账号文案不丢')
})

test('③ 材料码:供应商用配置比例;按历史送货单打码也封顶且核归属', () => {
  assert.match(puLabel, /private final SupplierPortalService supplierPortal/)
  assert.match(puLabel, /supplierPortal\.currentSupplierPrintRatio\(\)/, 'dialog/print 用供应商比例')
  assert.match(puLabel, /out\.put\("供应商限额", supplierRatio != null\)/, '弹窗回供应商限额标记')
  assert.match(puLabel, /currentSupplierCode\(\)/, '按历史送货单打码先认会话供应商')
  assert.match(puLabel, /该送货单不属于当前供应商/, '只能给自己供应商的送货单打码')
  assert.match(puLabel, /supplierPortal\.printOverRatioOf\(user\)/, '从账号/全局取比例')
  assert.match(puLabel, /超出可打印材料码数量/, '材料码按历史送货单打码也封顶')
  assert.match(puLabel, /lineUsed == 0\(上面刚核对\)/, '已有材料码的行由既有的按行判重挡在前面')
})

test('④ 供应商权限配置页可设置(默认配置 + 每账号覆盖)', () => {
  assert.match(account, /tt\('最高超额比例'\)/, '页面有输入项/列')
  assert.match(account, /defaults\.overRatioPct/, '默认配置含比例')
  assert.match(account, /overRatio: pct \/ 100/, '全局保存把百分数转比例')
  assert.match(account, /printOverRatio,/, '账号保存带 printOverRatio')
  assert.match(account, /ratioText\(row\)/, '账号列显示跟随默认或自己的比例')
  assert.match(account, /row\.printOverRatio == null/, '空 = 跟随默认')
  assert.match(migration, /MS_Description/, '迁移带中文注明')
})
