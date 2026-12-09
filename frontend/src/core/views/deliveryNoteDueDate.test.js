/**
 * deliveryNoteDueDate.test.js —— 「无金额送货单不印交期要求」的弹窗侧钉子(2026-12-16)
 *
 * 【用户口径】「供应商打印无金额送货单的时候不要交期要求那一行,有金额那一行保持不变」
 *   纸面(print-formats.printPuOrderNoAmount / printPuDeliveryNoteMerged)已删该列,
 *   纸面断言在 `business/print-formats.test.js` 的「送货单去掉交期要求列」那条。
 *   这里只管**弹窗**:填数/预览的表格与纸面同口径 ——
 *     ① 单张打印弹窗(`PurchaseOrderPrintDialog`,有金额/无金额共用):交期要求列只给有金额版
 *        (`v-if="showAmount"`,与 单价/小计 同一处理);
 *     ② 合单送货单弹窗(`MergedDeliveryNoteDialog`,只出无金额):这一列整列删掉,
 *        连带不再给行对象塞 `预计到货日期`(纸面不印 ⇒ 留着就是死数据,E1 无死代码)。
 *   ⚠ 不要用「文件里搜不到『交期要求』」当断言:有金额版还在用这个 label。
 *
 * 【为什么读源码钉】单测跑不了运行时(el-table + ElMessageBox),按仓库既有做法
 * (`purchaseOrderPrintRemark.test.js` / `mergeGenerate.test.js`)读源码断言关键片段。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const dialog = readFileSync(new URL('./PurchaseOrderPrintDialog.vue', import.meta.url), 'utf8')
const merged = readFileSync(new URL('./MergedDeliveryNoteDialog.vue', import.meta.url), 'utf8')

/** 取弹窗主表(勾选表)那一段:从 row-class-name 到合计数 */
function mainTable(src) {
  const at = src.indexOf(':row-class-name="rowClassOf"')
  assert.ok(at > 0, '找不到主表(el-table row-class-name)')
  const end = src.indexOf('class="pup-foot"', at)
  assert.ok(end > at, '找不到主表结束位置(合计数)')
  return src.slice(at, end)
}

test('① 单张打印弹窗:交期要求列只给「有金额」版式(v-if=showAmount)', () => {
  const table = mainTable(dialog)
  assert.match(table, /<el-table-column v-if="showAmount" :label="tt\('交期要求'\)" width="104">/,
    '交期要求列必须带 v-if=showAmount —— 无金额(送货单)纸面没有这一列')
  assert.ok(!/\n\s*<el-table-column :label="tt\('交期要求'\)"/.test(table),
    '不得留一条不带 v-if 的交期要求列(会在送货单版式里又冒出来)')
  // 有金额版仍要看见它:showAmount 由打印版式决定,fmt === 'amount' 才是采购订单
  assert.match(dialog, /const showAmount = computed\(\(\) => fmt\.value === 'amount'\)/, 'showAmount 判据不变')
})

test('② 合单送货单弹窗:交期要求列整列删除,行对象不再带 预计到货日期', () => {
  assert.ok(!merged.includes("tt('交期要求')"), '合单弹窗(只出送货单)不得再有交期要求列')
  assert.ok(!/预计到货日期\s*:/.test(merged), '行对象不再塞 预计到货日期(纸面不印,留着即死数据)')
  // 删除要留痕(后来的人能看到为什么没这一列)
  assert.ok(merged.includes('交期要求列已删（2026-12-16') || merged.includes('交期要求列已删(2026-12-16'),
    '删列处保留口径注释')
})
