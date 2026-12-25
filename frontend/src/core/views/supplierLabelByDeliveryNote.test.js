/**
 * supplierLabelByDeliveryNote.test.js — 供应商打印材料码按送货单 + 送货单可补打多份
 * 用户口径(2026-12-22):
 *   「供应商打印材料码必须根据送货单来打印（现在没有显示已经打印的送货单）。
 *     还有图三可以补打印几张」
 * 钉住:
 *   ① 供应商面板 MaterialLabelDialog 走 supplierMode:来源记录只列**已打印送货单(无金额)**,
 *      不再只列有金额采购订单;打开弹窗自动带入最近一张未打码送货单;
 *   ② 带入后本次打印数量严格取送货单数量(不再按订单剩余可打收小),行/数量锁定;
 *   ③ 未选送货单不许打印;确认时走 /supplier/portal/deliveryNote/labels(数量由服务端取送货单行);
 *      内部采购订单仍保留原 puLabelPrint 路径;
 *   ④ 送货单「重打」可填份数 1~50:后端打印次数按份数累加、纸面一次出多份同内容。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const materialLabel = read('./MaterialLabelDialog.vue')
const panel = read('./PanelxList.vue')
const printDialog = read('./PurchaseOrderPrintDialog.vue')
const printFormats = read('../../business/print-formats.js')
const puPrint = read('../../../../backend/src/main/java/com/yinjia/mes/service/PuPrintService.java')
const pxCtrl = read('../../../../backend/src/main/java/com/yinjia/mes/controller/PxController.java')
const en = read('../../i18n/locales/en.js')

test('① 供应商面板:来源只列已打印送货单(无金额),并自动带入最近一张未打码的', () => {
  assert.match(materialLabel, /panelCode: \{ type: String, default: 'PU_ORDER' \}/, '弹窗接收面板编码')
  assert.match(materialLabel, /const supplierMode = computed\(\(\) => props\.panelCode === 'SUPPLIER_PU_ORDER'\)/)
  assert.match(materialLabel, /r\['打印版式'\]\) === \(supplierMode\.value \? '无金额' : '有金额'\)/,
    '供应商面板来源记录筛无金额送货单;内部采购订单仍筛有金额')
  assert.match(materialLabel, /const candidate = poPrints\.value\.find\(\(r\) => !isUsedSrc\(r\['单据编号'\]\)\)/,
    '自动找最近一张还没打码的送货单')
  assert.match(materialLabel, /await applyPoPrint\(candidate, true\)/, '自动带入(静默)')
  assert.match(materialLabel, /syncPick\(supplierMode\.value \? \[\] : rows\.value/, '供应商面板未选送货单前不默认勾选订单行')
  assert.match(materialLabel, /已打印送货单（可据此打材料码）/, '来源区标题')
  assert.match(materialLabel, /按这张送货单打码/, '按钮文案')
  assert.match(panel, /<MaterialLabelDialog[^>]*:panel-code="panelCode"/, 'PanelxList 把面板编码传给弹窗')
})

test('② 带入数量=送货单数量(受可用余量/生单占用封顶,已完成不带入),且锁定不让改', () => {
  assert.match(materialLabel, /if \(rowDone\(r\)\) \{ qtyOf\[r\.id\] = 0; continue \}/,
    '已完成/被占用满的行不带入本次打印数量')
  assert.match(materialLabel, /const v = cap > 0 \? Math\.min\(q, cap\) : 0/,
    '供应商与内部同口径:按可用余量封顶(生单占用/已完成不可超)')
  assert.match(materialLabel, /sourceFormat\.value = String\(row\['打印版式'\] \|\| ''\)/, '记住来源打印版式')
  assert.match(materialLabel, /const lockedBySource = computed\(\(\) => !!sourcePrintNo\.value\)/, '带入后锁定')
  assert.match(materialLabel, /qtyOf\[r\.id\] = supplierMode\.value \? 0 : /, '未选送货单前本次数量为 0')
})

test('③ 必须按送货单:未选送货单拦下,确认走送货单打码接口;内部老路径仍在', () => {
  assert.match(materialLabel, /if \(supplierMode\.value && !sourcePrintNo\.value\) \{[\s\S]{0,200}return/,
    '供应商面板没选送货单不许打印')
  assert.match(materialLabel, /const useDeliveryNote = supplierMode\.value \|\| sourceFormat\.value === '无金额'/)
  assert.match(materialLabel, /printDeliveryLabels\(\{[\s\S]{0,300}docNos: \[sourcePrintNo\.value\]/,
    '走供应商门户送货单打码接口,只传源送货单号')
  assert.match(materialLabel, /await engine\.puLabelPrint\(\{/, '内部采购订单仍走原接口')
  assert.match(materialLabel, /送货单号: sourcePrintNo\.value/, '送货单打码每行带送货单号')
  assert.match(materialLabel, /批次号: batch/, '批次号仍由弹窗整单一个号带入')
  assert.match(materialLabel, /fromDelivery: useDeliveryNote/, '打印完成 emit 带来源标识')
  assert.match(panel, /fromDelivery/, '父面板按来源给不同完成提示')
})

test('④ 送货单重打可以补打多份(1~50):后端按份数累加打印次数', () => {
  assert.match(puPrint, /public Map<String, Object> reprint\(String printNo, String user, int copies\)/,
    'Service 支持份数重载')
  assert.match(puPrint, /\[打印次数\] = ISNULL\(\[打印次数\],0\) \+ \?/, '打印次数按份数累加')
  assert.match(puPrint, /out\.put\("本次份数", n\)/, '回本次份数')
  assert.match(pxCtrl, /body\.get\("copies"\)/, '控制器接 copies')
  assert.match(pxCtrl, /补打份数应在 1~50 之间/, '份数范围校验')
  assert.match(pxCtrl, /puPrint\.reprint\(docNo, currentUser\(\), copies\)/, '按份数重打')
  assert.match(printDialog, /ElMessageBox\.prompt\(/, '重打前问份数')
  assert.match(printDialog, /engine\.puPrintReprint\(row\['单据编号'\], copies\)/, '请求带份数')
  assert.match(printDialog, /copies,/, '打印层带份数')
  assert.match(printFormats, /function repeatSheetHtml\(html, copies\)/, '纸面复制份数')
  assert.match(printFormats, /repeatSheetHtml\(deliveryNoteHtml\(doc, lines, opts\), opts\?\.copies\)/, '送货单应用份数')
  assert.match(printFormats, /repeatSheetHtml\(body, opts\?\.copies\)/, '采购订单也应用份数')
})

test('⑦ 材料码重打可以补多份,且尾箱(数量<每箱数量)仍单独出卡', () => {
  const puLabel = read('../../../../backend/src/main/java/com/yinjia/mes/service/PuLabelService.java')
  const ctrl = read('../../../../backend/src/main/java/com/yinjia/mes/controller/PxController.java')
  const deliveryDlg = read('../../views/scm/DeliveryNoteLabelDialog.vue')
  const split = read('../../business/materialCardSplit.js')
  assert.match(puLabel, /public Map<String, Object> reprint\(String docNo, String user, int copies\)/,
    '材料码 reprint 支持份数重载')
  assert.match(puLabel, /\[打印次数\] = ISNULL\(\[打印次数\],0\) \+ \?/, '材料码打印次数按份数累加')
  assert.match(puLabel, /out\.put\("本次份数", n\)/, '回本次份数')
  assert.match(ctrl, /puLabel\.reprint\(docNo, currentUser\(\), copies\)/, '材料码控制器按份数重打')
  assert.match(materialLabel, /engine\.puLabelReprint\(row\['单据编号'\], copies\)/, '弹窗请求带份数')
  assert.match(materialLabel, /baseCards\.length \* copies > MAX_CARDS/, '多份张数超限要拦')
  assert.match(materialLabel, /const baseCards = cardsOf\(res\)/, '重打共用 cardsOf(尾箱已展开)')
  assert.match(deliveryDlg, /deliveryLabelCards\(lines,/, '历史送货单页重打也复用尾箱口径')
  assert.match(deliveryDlg, /request\.post\('\/px\/puLabel\/reprint', \{ docNo: no, copies \}\)/, '历史送货单页重打带份数')
  assert.match(split, /if \(rem > 0\) out\.push\(\{ \.\.\.base, 数量: rem \}\)/, '尾箱单独一张卡')
})

test('⑧ 供应商按送货单打印仍必填每箱数量(带入只锁数量/行,每箱数量可填)', () => {
  assert.match(materialLabel, /const missing = all\.filter\(\(l\) => !\(Number\(l\['每箱数量'\]\) > 0\)\)/,
    '每箱数量必填校验仍在')
  assert.match(materialLabel, /请填写每箱数量（必填）/, '提示仍是每箱数量必填')
  assert.match(materialLabel, /每箱数量: Number\(boxOf\[r\.id\] \|\| 0\) \|\| 0/, '提交带每箱数量')
  const boxBlock = materialLabel.slice(materialLabel.indexOf('mlq-req'), materialLabel.indexOf('计量单位'))
  assert.ok(!/lockedBySource/.test(boxBlock), '带入后每箱数量仍可填,不跟数量一起锁')
})

test('⑥ 后端按送货单打码:数量取送货单行,但受生单占用/已完成/余量限制', () => {
  const puLabel = read('../../../../backend/src/main/java/com/yinjia/mes/service/PuLabelService.java')
  assert.match(puLabel, /数量就取送货单行/, '注释/口径说明按送货单')
  assert.match(puLabel, /ISNULL\(l\.\[打印数量\],0\) AS 送货数量/, '送货数量仍取 bl_pu_print.打印数量')
  assert.doesNotMatch(puLabel, /超出可打印材料码数量/, '提示文案仍是可打印量(订单剩余可打/可用数量)')
  assert.match(puLabel, /lineUsed != null && lineUsed > 0/, '已打过材料码的行仍按行判重')
  assert.match(puLabel, /不能打印材料码\(可打开查看/, '已完成/被占用满的行不可打印材料码')
  assert.match(puLabel, /生单占用/, '打码也受生单占用量限制')
})

test('⑤ 新增 UI 文案 en 有译文且不露中文', () => {
  const keys = [
    '供应商打印材料码必须按送货单打印：请先在下方选择一张已打印的送货单（没有送货单请先打印订单无金额）',
    '已按送货单带入：本次打印数量和行已锁定；「每箱数量」仍可填，也能改上面的批次号和生产日期',
    '已打印送货单（可据此打材料码）',
    '点「按这张送货单打码」把送货单上的数量带入上面各行；本次打印数量/行锁定，只可改批次号、生产日期、每箱数量',
    '按这张送货单打码',
    '该订单还没有打印过送货单',
    '请先在下方选择一张已打印的送货单，再按送货单打印材料码',
    '这张送货单的明细在这张订单里没有可打的量',
    '已按送货单',
    '已按送货单登记材料码',
    '请输入要补打的份数（1~50）',
    '重打/补打',
    '请输入 1~50 的整数',
    '补打份数应在 1~50 之间',
    '已重打 {n} 份（第 {t} 次）',
  ]
  for (const k of keys) {
    const rx = new RegExp(`'${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*'([^']*)'`)
    const m = en.match(rx)
    assert.ok(m, `en.js 缺少词条:${k}`)
    assert.ok(!/[\u4e00-\u9fa5]/.test(m[1]), `en.js 的 ${k} 译文不应含中文`)
  }
})
