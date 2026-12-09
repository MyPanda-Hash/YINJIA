/**
 * purchaseOrderPrintRemark.test.js —— 「单张送货单也能填备注」的钉子(2026-12-15)
 *
 * 【用户原话】「直接打印无金额和打印合单生单有区别(缺少备注)等」
 *   ⇒ 对照同一个人的要求(2026-12-07)「采购订单的无金额打印(送货单)也需要有和合单生单一样的功能」:
 *     合单送货单(MergedDeliveryNoteDialog)弹窗里已经能**双击行添加备注**,而单张「打印订单无金额」
 *     弹窗(PurchaseOrderPrintDialog)的表格里压根没有「备注」列 —— 同一张送货单,一边能填一边不能,
 *     纸面「备注」列只能吃到订单行备注(bl_pu_order.备注),现场想临时加一句「11/23,送303」只能改订单。
 *
 * 【本次钉住的四件事】
 *   ① 无金额(送货单)版式多一列「备注」,双击行弹窗填写(与合单同一套交互/提示词);
 *   ② 默认值 = **订单行备注** —— 不改就与改造前的纸面逐字一致(不能为了"像合单"就默认清空);
 *   ③ 提交时只在无金额版式带 `备注`;有金额不带(后端 null 回落订单行备注,纸面一个字节不变);
 *   ④ 合计行补「赠品合计」,与合单送货单同口径(只合计勾选行)。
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

test('① 无金额(送货单)主表有「备注」列,且双击行可填(2026-12-15 用户口径)', () => {
  const table = mainTable()
  assert.match(table, /<el-table-column v-if="!showAmount" :label="tt\('备注'\)" min-width="160">/,
    '备注列只在无金额版式出现(有金额纸面备注取订单行备注,不动)')
  assert.match(table, /双击添加备注/, '空值格提示「双击添加备注」')
  assert.match(table, /@row-dblclick="onRowDblclick"/, '双击行打开备注输入')
  // 列序与合单送货单一致:备注在「交期要求」之前
  const remarkAt = table.indexOf("tt('备注')")
  const dueAt = table.indexOf("tt('交期要求')")
  assert.ok(remarkAt > 0 && dueAt > remarkAt, '备注列必须排在交期要求之前(与合单送货单同列序)')
})

test('② 双击备注走 ElMessageBox.prompt,文案与合单送货单同一套', () => {
  assert.match(dialog, /if \(showAmount\.value \|\| !row\) return/, '有金额版式不弹备注(没有那一列)')
  assert.match(dialog, /t\.closest\('input,button,textarea,\.el-input,\.el-checkbox,\.el-select'\)/,
    '点在输入框/勾选框上不弹窗(与合单同一条守卫)')
  assert.match(dialog, /ElMessageBox\.prompt\(tt\('备注会印在送货单该行'\), tt\('添加备注'\)/,
    '备注弹窗标题/说明与合单送货单一致')
  assert.match(dialog, /inputValidator: \(v\) => String\(v \|\| ''\)\.length <= 200/,
    '200 字上限与合单一致')
  // 提示词复用同一批 key(不新增词条 ⇒ 9 种语言都已有译名)
  assert.match(dialog, /tt\('双击行添加备注'\)/, '表头/悬浮提示复用合单词条')
  assert.match(en, /'双击行添加备注': 'Double-click the row to add a remark'/, 'en 译名已存在')
  assert.match(merged, /tt\('双击行添加备注'\)/, '同一词条合单也在用(两边不各写一份)')
})

test('③ 默认值 = 订单行备注;只有无金额版式把它提交上去', () => {
  assert.match(dialog, /const remarkOf = reactive\(\{\}\)/, '备注按行键存在弹窗局部状态里')
  assert.match(dialog, /remarkOf\[keyOf\(l, i\)\] = String\(l\['备注'\] \?\? ''\)/,
    '开窗默认带出订单行备注(改造前纸面就是它,不能默认清空)')
  assert.match(dialog, /Object\.keys\(remarkOf\)\.forEach\(\(k\) => delete remarkOf\[k\]\)/,
    '每次开窗先清空上一次的备注')
  assert.match(dialog, /\.\.\.\(showAmount\.value \? \{\} : \{ 备注: String\(remarkOf\[r\.__key\] \|\| ''\) \}\)/,
    '无金额才带 备注;有金额不带')
  // 后端契约:请求行带了 备注 就用请求的,没带回落订单行备注(早于本次改动就有,防被改坏)
  assert.match(puPrint, /Object remarkIn = r\.get\("备注"\)/, '服务端仍读请求行的 备注')
  assert.match(puPrint, /row\.put\("备注", remarkIn == null \? str\(line\.get\("备注"\)\) : str\(remarkIn\)\)/,
    '没带 备注(有金额/老调用方)仍回落订单行备注')
})

test('④ 合计行补「赠品合计」,与合单送货单同口径', () => {
  assert.match(dialog, /<span v-if="!showAmount"> · \{\{ tt\('赠品合计'\) \}\}：<b>\{\{ qtyText\(totalGift\) \}\}<\/b><\/span>/,
    '无金额版式显示赠品合计')
  assert.match(dialog, /const totalGift = computed\(\(\) => \{[\s\S]*?pickedKeys\.value\.has\(r\.__key\)[\s\S]*?giftOf\[r\.__key\]/,
    '只合计勾选行的赠品数量(与总数量同口径)')
  assert.match(merged, /tt\('赠品合计'\)/, '合单送货单本来就有这一格')
})
