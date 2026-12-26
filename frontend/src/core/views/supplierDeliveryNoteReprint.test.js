/**
 * supplierDeliveryNoteReprint.test.js — 历史送货单页面「补打送货单」(2026-12-26)
 *
 * 用户口径:「历史打印送货单界面打印给一个按钮，就是可以补打送货单」
 * 钉住:
 *   ① 页面底部打印条有「补打送货单」按钮,选中单据后按份数(1~50)补打;
 *   ② 走 /supplier/portal/deliveryNote/reprint,合并送货单一组 MP 一起补打;
 *   ③ 后端按落库快照原样重打:只累加打印次数,不改数量;供应商按归属核对,
 *      多张必须同供应商且同一合并批次;行带来源订单号供合并纸张按行印订单编号;
 *   ④ 纸面沿用送货单版式(printPuDeliveryNoteMerged),不改其他打印口径。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const page = read('../../views/scm/SupplierDeliveryNotePrint.vue')
const api = read('../../business/supplierDeliveryNoteApi.js')
const controller = read('../../../../backend/src/main/java/com/yinjia/mes/controller/SupplierPortalController.java')
const puPrint = read('../../../../backend/src/main/java/com/yinjia/mes/service/PuPrintService.java')
const en = read('../../i18n/locales/en.js')

test('① 页面:历史送货单底部有「补打送货单」按钮,按份数补打', () => {
  assert.match(page, /@click="reprintDeliveryNote"/, '按钮绑定补打函数')
  assert.match(page, /tt\('补打送货单'\)/, '按钮文案')
  assert.match(page, /async function reprintDeliveryNote\(\)/, '补打函数存在')
  assert.match(page, /ElMessageBox\.prompt\(/, '先问补打份数')
  assert.match(page, /请输入要补打的份数（1~50）/, '份数提示复用既有词条')
  assert.match(page, /补打份数应在 1~50 之间/, '份数范围校验')
  assert.match(page, /reprintDeliveryNotes\(\{ docNos: paperNos, copies \}\)/, '按选中送货单一组提交')
  assert.match(page, /printPuDeliveryNoteMerged\(printDocument\(doc, res\), printRows, \{[\s\S]{0,120}?copies/,
    '合并送货单/单张送货单都用送货单版式重打,份数透传')
  assert.match(page, /paper: loadPaperPref\(\)/, '沿用本机纸型')
})

test('② 接口:前端走 /supplier/portal/deliveryNote/reprint', () => {
  assert.match(api, /export async function reprintDeliveryNotes\(\{ docNos, docNo, copies = 1 \}\)/, '导出补打接口')
  assert.match(api, /request\.post\('\/supplier\/portal\/deliveryNote\/reprint', \{ docNos: docs, copies \}\)/,
    'POST 路径与参数')
})

test('③ 后端控制器:走门户权限闸门 + 份数校验 + 供应商归属', () => {
  assert.match(controller, /@PostMapping\("\/deliveryNote\/reprint"\)/, '新增补打端点')
  assert.match(controller, /public ApiResult<Map<String, Object>> deliveryNoteReprint\(/, '方法存在')
  assert.match(controller, /requireDeliveryNoteView\(\);[\s\S]{0,2500}?puPrint\.reprintDeliveryNote\(docNos,/, '复用历史送货单查看闸门')
  assert.match(controller, /补打份数应在 1~50 之间/, '份数 1~50 校验')
  assert.match(controller, /SupplierPortalService\.currentUserName\(\), copies, portal\.currentSupplierCode\(\)\)/,
    '传当前用户、份数和供应商会话编码')
})

test('④ 后端服务:按快照重打合并组,只累加打印次数;已完成/占用逻辑不受影响', () => {
  assert.match(puPrint, /public Map<String, Object> reprintDeliveryNote\(List<String> docNos, String user, int copies,\s*\n\s*String sessionSupplierCode\)/,
    '服务方法签名')
  assert.match(puPrint, /FMT_NO_AMOUNT\.equals\(str\(h\.get\("fmt"\)\)\)/, '只允许无金额送货单')
  assert.match(puPrint, /该送货单不属于当前供应商/, '供应商逐单归属核对')
  assert.match(puPrint, /一次补打的送货单必须属于同一供应商/, '多张同供应商核对')
  assert.match(puPrint, /所选记录不是同一张合并送货单|所选记录没有合并批次号/, '合并送货单合并批次核对')
  assert.match(puPrint, /\[打印次数\] = ISNULL\(\[打印次数\],0\) \+ \?/, '只累加打印次数')
  assert.match(puPrint, /m\.put\("来源订单号", orderNo\)/, '重打行带来源订单号(合并纸按行印订单编号)')
  assert.match(puPrint, /out\.put\("单据编号s", nos\)/, '回传本组 MP 单号')
  assert.match(puPrint, /out\.put\("本次份数", n\)/, '回传份数')
  // 不改变已落地口径:重打不新增记录、不改数量
  assert.doesNotMatch(puPrint.slice(puPrint.indexOf('reprintDeliveryNote')), /INSERT INTO " \+ HEAD/,
    '补打不新增打印记录')
})

test('⑤ 新增文案有英文译名', () => {
  for (const [k, v] of [
    ['补打送货单', 'Reprint delivery note'],
    ['已补打送货单 {n} 份', 'Reprinted {n} delivery note copies'],
  ]) {
    const rx = new RegExp(`'${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*'([^']*)'`)
    const m = en.match(rx)
    assert.ok(m, `en.js 缺少词条:${k}`)
    assert.ok(!/[\u4e00-\u9fa5]/.test(m[1]), `en.js 的 ${k} 译文不应含中文`)
    assert.match(m[1], new RegExp(v.slice(0, 5)))
  }
})
