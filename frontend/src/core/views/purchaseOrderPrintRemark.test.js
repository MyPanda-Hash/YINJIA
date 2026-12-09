/**
 * purchaseOrderPrintRemark.test.js —— 「打印弹窗的备注只能双击手动填」的钉子(2026-12-15 两轮口径)
 *
 * 【第一轮(同日早)】「直接打印无金额和打印合单生单有区别(缺少备注)等」
 *   ⇒ 无金额(送货单)弹窗补了「备注」列。
 * 【第二轮(同日,本文件当前口径)】「备注应该是双击增加的,**有金额也需要**。
 *   **不是带入采购订单的行备注**。和合单生单一样手动加」
 *   ⇒ ① 两个版式都有「备注」列;② 默认空、只认双击填的值(不再回落 bl_pu_order.备注);
 *     ③ 提交时**空串也显式传**(后端只在 remarkIn == null 时回落行备注,传 '' 才算"没备注")。
 *
 * 【为什么读源码钉】单测跑不了运行时(el-table + ElMessageBox),按仓库既有做法
 * (mergeGenerate.test.js / approvalSeparation.test.js)读源码断言关键片段。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const dialog = readFileSync(new URL('./PurchaseOrderPrintDialog.vue', import.meta.url), 'utf8')
const merged = readFileSync(new URL('./MergedDeliveryNoteDialog.vue', import.meta.url), 'utf8')
const puPrint = readFileSync(
  new URL('../../../../backend/src/main/java/com/yinjia/mes/service/PuPrintService.java', import.meta.url), 'utf8')
const en = readFileSync(new URL('../../i18n/locales/en.js', import.meta.url), 'utf8')

/** 取主表(勾选表)那一段:从 row-class-name 到合计数 */
function mainTable() {
  const at = dialog.indexOf(':row-class-name="rowClassOf"')
  assert.ok(at > 0, '找不到主表(el-table row-class-name)')
  const end = dialog.indexOf('class="pup-foot"', at)
  assert.ok(end > at, '找不到主表结束位置(合计数)')
  return dialog.slice(at, end)
}

test('① 备注列两个版式都有(不再只给无金额),且排在交期要求之前', () => {
  const table = mainTable()
  assert.match(table, /<el-table-column :label="tt\('备注'\)" min-width="150">/,
    '备注列不带 v-if —— 有金额(采购订单)也要能填')
  assert.ok(!/v-if="!showAmount" :label="tt\('备注'\)"/.test(table), '不得再按版式收起备注列')
  assert.match(table, /双击添加备注/, '空值格提示「双击添加备注」')
  assert.match(table, /@row-dblclick="onRowDblclick"/, '双击行打开备注输入')
  const remarkAt = table.indexOf("tt('备注')")
  const dueAt = table.indexOf("tt('交期要求')")
  assert.ok(remarkAt > 0 && dueAt > remarkAt, '备注列必须排在交期要求之前(与合单送货单同列序)')
})

test('② 双击备注走 ElMessageBox.prompt,两个版式都生效、文案中性', () => {
  assert.match(dialog, /async function onRowDblclick\(row, column, event\) \{\r?\n  if \(!row\) return/,
    '不再按版式短路(有金额也能双击)')
  assert.match(dialog, /t\.closest\('input,button,textarea,\.el-input,\.el-checkbox,\.el-select'\)/,
    '点在输入框/勾选框上不弹窗(与合单同一条守卫)')
  assert.match(dialog, /ElMessageBox\.prompt\(tt\('备注会印在这张单据该行'\), tt\('添加备注'\)/,
    '说明文字改成中性(本弹窗既出送货单也出采购订单)')
  assert.match(dialog, /inputValidator: \(v\) => String\(v \|\| ''\)\.length <= 200/,
    '200 字上限与合单一致')
  assert.match(dialog, /tt\('双击行添加备注'\)/, '提示条/悬浮复用同一词条')
  assert.match(en, /'双击行添加备注': 'Double-click the row to add a remark'/, 'en 译名已存在')
  assert.match(en, /'备注会印在这张单据该行': /, '新词条有英文译名')
  assert.match(merged, /tt\('双击行添加备注'\)/, '合单也在用同一词条(两边不各写一份)')
})

test('③ 默认空、只认手动填;提交时空串也显式传(不许回落订单行备注)', () => {
  assert.match(dialog, /const remarkOf = reactive\(\{\}\)/, '备注按行键存在弹窗局部状态里')
  assert.match(dialog, /remarkOf\[keyOf\(l, i\)\] = ''/, '开窗默认空 —— 不带入订单行备注')
  assert.ok(!/remarkOf\[keyOf\(l, i\)\] = String\(l\['备注'\]/.test(dialog), '不得再从明细行备注预填')
  assert.match(dialog, /Object\.keys\(remarkOf\)\.forEach\(\(k\) => delete remarkOf\[k\]\)/, '每次开窗先清空')
  assert.match(dialog, /^\s+备注: String\(remarkOf\[r\.__key\] \|\| ''\),$/m, '两个版式都提交备注,空串也传')
  // 后端契约:请求行带了 备注(含空串)就用请求的,没带(null)才回落订单行备注
  assert.match(puPrint, /Object remarkIn = r\.get\("备注"\)/, '服务端读请求行的 备注')
  assert.match(puPrint, /row\.put\("备注", remarkIn == null \? str\(line\.get\("备注"\)\) : str\(remarkIn\)\)/,
    '空串 ≠ null ⇒ 传空串即"本行没备注"')
})

test('④ 合计行补「赠品合计」,与合单送货单同口径', () => {
  assert.match(dialog, /<span v-if="!showAmount"> · \{\{ tt\('赠品合计'\) \}\}：<b>\{\{ qtyText\(totalGift\) \}\}<\/b><\/span>/,
    '无金额版式显示赠品合计')
  assert.match(dialog, /const totalGift = computed\(\(\) => \{[\s\S]*?pickedKeys\.value\.has\(r\.__key\)[\s\S]*?giftOf\[r\.__key\]/,
    '只合计勾选行的赠品数量(与总数量同口径)')
  assert.match(merged, /tt\('赠品合计'\)/, '合单送货单本来就有这一格')
})
