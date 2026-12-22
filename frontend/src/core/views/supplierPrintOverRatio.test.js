/**
 * supplierPrintOverRatio.test.js — 供应商打印「不允许超送」的钉子(2026-12-22)
 *
 * 用户口径(2026-12-22):「供应商打印不能设置超送,必须等于订单数量,赠品保留」。
 * 取代 2026-12-15 的「最高超额比例(默认 20%,供应商权限配置可设)」。
 * 钉住:
 *   ① 比例真源固定 0:SupplierPortalService 三个取比例方法都返回 0,
 *      账号列表/账号保存/全局默认接口都不再提供超送比例;
 *   ② 送货单(无金额)与材料码上限 = 订单数量(滚动扣减 已送/已退回/已打印),有金额版式仍不设额度;
 *   ③ 赠品数量照旧保留(单张/合单弹窗手填、后端不并入订单数量上限);
 *   ④ 供应商权限配置页不再有「最高超额比例」可填项;清理迁移把库里旧值归零。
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
const materialLabel = read('./MaterialLabelDialog.vue')
const cleanupMigration = '../../../../tools/migrate-supplier-print-no-over-ratio-20261222.sql'
const manifest = read('../../../../tools/db-migrations.txt')

test('① 比例固定 0:配置项/账号覆盖/全局参数都不再被读取或写入', () => {
  assert.match(portal, /public double globalPrintOverRatio\(\)\s*\{\s*return 0d;/, '全局比例固定 0')
  assert.match(portal, /public double printOverRatioOf\(String username\)\s*\{\s*return 0d;/, '账号覆盖不再生效')
  assert.match(portal, /public double currentPrintOverRatio\(\)\s*\{\s*return 0d;/, '当前会话比例固定 0')
  assert.doesNotMatch(portal, /print_over_ratio AS printOverRatio/, '账号列表不再回超送比例')
  assert.doesNotMatch(portal, /body\.containsKey\("printOverRatio"\)/, '账号保存不再写超送比例')
  assert.doesNotMatch(portal, /PRINT_OVER_RATIO_FALLBACK = 0\.20d/, '20% 兜底已撤')
  assert.doesNotMatch(ctrl, /b\.get\("overRatio"\)/, '控制器 /defaults 不再接收 overRatio')
  assert.match(ctrl, /overRatio 一律忽略/, '控制器注释说明忽略旧字段')
})

test('② 送货单/材料码不允许超送,有金额版式仍不设额度', () => {
  assert.match(puPrint, /private double printOverRatio\(\)\s*\{\s*return 0d;/, '打印比例固定 0')
  assert.match(puPrint, /boolean printLimit = FMT_NO_AMOUNT\.equals\(fmt\)/, '无金额版式限额')
  assert.match(puPrint, /不允许超送:订单数量/, '超限提示为不允许超送')
  assert.match(puPrint, /out\.put\("限额", FMT_NO_AMOUNT\.equals\(fmt\)\)/, '额度接口下发限额标记')
  assert.match(singlePrint, /送货单打印数量不能超过订单数量（不超送，赠品数量照常填写）/, '单张弹窗提示不超送')
  assert.doesNotMatch(singlePrint, /打印送货单最高可超额/, '旧最高超额提示已撤')
  assert.match(singlePrint, /打印数量不设上限/, '有金额版式仍保留不设上限文案')
  assert.match(mergedDialog, /送货单打印数量不能超过订单数量（不超送，赠品数量照常填写）/, '合单弹窗提示不超送')
  assert.match(mergedDialog, /限额: !!info\.limit/, '合单弹窗按单取限额')
  assert.match(mergedDialog, /打印数量不设上限/, '合单不限额版式文案不丢')
})

test('③ 材料码上限=订单数量,历史送货单打码仍封顶且供应商核归属', () => {
  assert.match(puLabel, /private double printOverRatio\(\)\s*\{\s*return 0d;/, '材料码比例固定 0')
  assert.doesNotMatch(puLabel, /supplierPortal\.currentPrintOverRatio\(\)/, '不再读取可配置比例')
  assert.match(puLabel, /out\.put\("限额", true\)/, '弹窗回限额标记')
  assert.match(puLabel, /currentSupplierCode\(\)/, '按历史送货单打码先认会话供应商')
  assert.match(puLabel, /该送货单不属于当前供应商/, '供应商只能给自己供应商的送货单打码')
  assert.match(puLabel, /不允许超送:订单数量/, '材料码超限提示为不允许超送')
  assert.match(puLabel, /lineUsed != null && lineUsed > 0/, '已有材料码的行仍按行判重')
  assert.match(puLabel, /数量就取送货单行/, '按送货单打码:数量取送货单行')
  assert.doesNotMatch(puLabel, /超出可打印材料码数量/, '送货单打码不再拿订单剩余可打二次卡')
  assert.match(materialLabel, /打印上限 = 订单数量 − 已送 \+ 已退回 − 已打印未生单（不允许超送/, '材料码弹窗提示新公式')
  assert.doesNotMatch(materialLabel, /最高超额比例.*Math\.round|最高超额比例.*overRatio/, '材料码弹窗不再显示超送比例')
})

test('④ 赠品保留:单张/合单弹窗与后端都不丢赠品数量', () => {
  assert.match(singlePrint, /giftOf\[row\.__key\]/, '单张弹窗保留赠品数量输入')
  assert.match(singlePrint, /赠品数量: showAmount\.value \? 0 : Number\(giftOf/, '提交仍带赠品数量')
  assert.match(mergedDialog, /row\['赠品数量'\]/, '合单弹窗保留赠品数量输入')
  assert.match(mergedDialog, /赠品数量: Number\(r\['赠品数量'\] \|\| 0\)/, '合单提交仍带赠品数量')
  assert.match(puPrint, /double gift = Math\.max\(0d, num\(r\.get\("赠品数量"\)\)\)/, '后端照旧读取赠品数量')
  assert.match(puPrint, /double allowed = BatchService\.overAllowance\(orderQty, used, ret, ratio, nd\)/,
    '订单数量上限只卡打印数量,不并入赠品')
})

test('⑤ 供应商权限配置页不再能设置超送比例', () => {
  assert.doesNotMatch(account, /defaults\.overRatioPct/, '默认配置不再有比例输入')
  assert.doesNotMatch(account, /printOverRatioPct/, '账号编辑不再有比例输入')
  assert.doesNotMatch(account, /ratioText\(row\)/, '账号表不再有比例列')
  assert.doesNotMatch(account, /overRatio: pct \/ 100/, '保存不再转比例')
  assert.doesNotMatch(account, /printOverRatio,/, '账号保存不再带比例')
  assert.match(account, /供应商打印不允许超送：送货单和材料码的打印数量上限等于订单数量/, '只留口径说明')
})

test('⑥ 清理迁移已登记:旧比例参数归 0 + 账号覆盖清空', () => {
  assert.ok(existsSync(new URL(cleanupMigration, import.meta.url)), '清理迁移文件存在')
  const mig = read(cleanupMigration)
  assert.match(mig, /supplier_portal\.print_over_ratio/, '把旧全局参数归零')
  assert.match(mig, /UPDATE dbo\.yj_supplier_account SET print_over_ratio = NULL/, '清空账号覆盖')
  assert.match(mig, /SET setting_value = N'0'/, '全局参数写 0')
  assert.match(mig, /MS_Description/, '更新列中文注明')
  assert.match(manifest, /migrate-supplier-print-no-over-ratio-20261222\.sql/, '迁移已登记到迁移链')
})
