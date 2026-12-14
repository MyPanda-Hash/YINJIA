/**
 * print-formats.test.js — printProductCards 卡面渲染单测(2026-09-28,采购入库单·打印标识卡)
 * 口径:
 *  ① 单据行多带可选键(订单编号/供应商名称/数量/批次/生产日期)时卡面填充事实值;
 *  ② 商品档案旧调用(只传 编码/规格)行为不变——可选键留空(空 <span class="v">)手填;
 *  ③ 二维码内容=公司代码@物料编码[@批号](2026-09-28 旧系统扫码口径:带批号三段/不带两段,规格·数量不进码),
 *     由导出的 productCardQrText 直接断言;卡面 img data:image/png 仍由 qrcode 库真实生成;
 *  ④ 2026-09-28 flex 版式:标签 .lb 恒不折行,值区 .v word-break:break-all 过长自动转行,空值保留 22mm 手填横线。
 *  ⑤ 仓位标识卡(printLocationCards;2026-09-28 建为库位卡,2026-10-08 库位→仓位术语统一):
 *     同款 75×100mm,卡面=仓库/仓位地址/仓位编码(不含商品字段),
 *     二维码=仓库编码@仓位编码 固定两段(2026-10-18 去地址段;locationCardQrText 直接断言)。
 * ⚠ 2026-10-20:全部版式从**子窗口打印**(window.open + document.write)改成**页面内打印层**
 *   (`@core/panel/printChannel`)。所以这里改成 mock document/body 并抓 `#yj-print-host` 的 innerHTML;
 *   同时**故意不提供 window.open** —— 谁再往回写弹窗打印,单测立刻 TypeError。
 * 运行:npm test(node --test)——mock window/document 捕获打印 HTML,不起浏览器。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import QRCode from 'qrcode'

const captured = { html: '', printed: 0 }
function makeEl(tag) {
  return {
    tagName: String(tag).toUpperCase(), id: '', innerHTML: '', textContent: '', style: {},
    children: [],
    appendChild(child) {
      this.children.push(child)
      if (child && child.id === 'yj-print-host') captured.html = child.innerHTML
      return child
    },
    remove() { /* noop */ },
  }
}
const head = makeEl('head')
const body = makeEl('body')
// document.title 赋值记录(2026-11-04):打印通道会临时改浏览器标题当作打印页眉/PDF 默认文件名,
// 排单计划要求它随工序产线变 —— 这里记下每一次赋值供断言。
const documentTitleLog = []
let documentTitle = ''
globalThis.document = {
  get title() { return documentTitle },
  set title(v) { documentTitle = String(v ?? ''); documentTitleLog.push(documentTitle) },
  head, body,
  createElement: makeEl,
  getElementById: () => null,     // 清理阶段取不到 → 什么都不做
  addEventListener() {}, removeEventListener() {},
}
globalThis.window = {
  // 刻意**不提供 open**:页面内打印不再开子窗口(见文件头 2026-10-20)
  addEventListener() {}, removeEventListener() {},
  print() { captured.printed++ },
}
globalThis.requestAnimationFrame = (cb) => { cb(); return 1 }
globalThis.alert = () => { throw new Error('不应触发打印失败告警') }

const { printProductCards, productCardQrText, printPuOrder, printPuOrderNoAmount, printPuDeliveryNoteMerged, printLocationCards, locationCardQrText,
  schedPlanSheetHtml, planSheetDates, printSchedPlanSheet, pickPlanSheetRows, planSheetShop, planSheetTitle, planSheetDatesFromRows, planSheetWindow, ymdAddDays, MAX_SHEET_DAYS, planSheetPrintDates, PLAN_SHEET_DEFAULT_DAYS, PLAN_SHEET_MAX_PRINT_DAYS, planSheetUnreportedQty, pickSlipHtml, mixSheetHtml, printWoQr, moldPlanQty } = await import('./print-formats.js')

test('单据行(带可选键):订单编号/供应商/数量/批次/生产日期填充进卡面', async () => {
  const before = captured.printed
  const sent = await printProductCards([{
    编码: 'Y-CSA-23', 规格: '2-3mm', 数量: 11, 批次: '20260928',
    订单编号: 'YJ-20260921-05', 供应商名称: '淄博宗立新材料科技有限公司', 生产日期: '2026-09-21',
  }])
  assert.equal(sent, true)
  assert.equal(captured.printed, before + 1, '走页面内打印(window.print 一次,不开子窗口)')
  const html = captured.html
  assert.ok(html.includes('YJ-20260921-05'), '订单编号应出现在卡面')
  assert.ok(html.includes('淄博宗立新材料科技有限公司'), '供应商名称应出现在卡面')
  assert.ok(html.includes('Y-CSA-23'), '物料编码取自 编码 键')
  assert.ok(html.includes('2-3mm'), '物料规格取自 规格 键')
  assert.ok(html.includes('20260928'), '批次填充')
  assert.ok(html.includes('2026-09-21'), '生产日期填充')
  // 数量 11 在卡面(避免误命中二维码 data URL 里的随机串,用带标签上下文断言;flex 版式=标签 .lb 包裹)
  assert.ok(/数　　量：<\/span><span class="v">11/.test(html), '数量填充')
  assert.ok(/data:image\/png/.test(html), '二维码应生成 data URL')
  // 二维码内容(2026-09-28 旧系统扫码口径):带批号=公司代码@物料编码@批号
  assert.equal(productCardQrText({ 编码: 'XH-SX80250SX', 批次: '20060908' }), '0@XH-SX80250SX@20060908', '带批号三段式')
  // flex 版式注入:值区可转行(2026-09-28 供应商名称过长溢出卡边的修正)
  assert.ok(html.includes('word-break:break-all'), '.v 值区应带 word-break:break-all(过长自动转行)')
  assert.ok(/class="lb">供应商名称：/.test(html), '字段标签应包 .lb(恒不折行)')
})

// 🔴 2026-12-08 用户报障「采购订单打印标识卡,偶数页出现空页」(「预览的时候就看到了」)的回归闸。
//   根因:`.card{height:100mm}` 与纸高 100mm 只差 0.003px,卡底死死贴页边界 ⇒ 浏览器分页取整时
//   一张卡被判成跨页,多出的那页只有几像素高 = 一整页空白,且必然隔一页出现一次。
//   修法:卡高收到 99.6mm 留出安全余量 + 分页只加在非末张 + break-inside:avoid。
test('采购标识卡:卡高留安全余量,分页只加在非末张(偶数页空页的回归闸)', async () => {
  await printProductCards([
    { 编码: 'CB-001', 规格: 'D50', 数量: 100, 批次: 'PL1' },
    { 编码: 'CB-002', 规格: 'D50', 数量: 100, 批次: 'PL1' },
  ])
  const html = captured.html
  // ① 卡高必须**小于**纸高(99.6mm vs 100mm),否则卡底贴边 ⇒ 分页翻转出空白页
  assert.match(html, /\.card\{[^}]*height:99\.6mm/, '卡高收到 99.6mm,给分页留 0.4mm 余量')
  assert.ok(!/\.card\{[^}]*height:100mm/.test(html), '卡高不许再等于纸高(贴边会出偶数页空白页)')
  assert.match(html, /\.card\{[^}]*max-height:99\.6mm/, 'max-height 兜底')
  assert.match(html, /\.card\{[^}]*break-inside:avoid/, '一张卡不许被劈成两页')
  // ② 分页只在"后面还有卡"时发生,最后一张不分页
  assert.match(html, /\.card:not\(:last-child\)\{page-break-after:always/, '只在还有下一张时分页')
  assert.ok(!/\.card\{[^}]*page-break-after:always/.test(html), '分页不许无条件加在每张上')
  // ③ 纸型仍是 75×100mm(卡面尺寸不变,只是卡框矮了 0.4mm)
  assert.match(html, /@page\{size:75mm 100mm/, '纸型不变')
})

// 2026-12-10 第三轮用户口径「字也要往下调整……现在只有横板能打出完整的二维码、能让物料编码正确显示
//   就可以了,而不是把这个二维码放在正中间」:卡面整块下移 27mm(横版可见带 25~100mm),二维码靠右下。
test('标识卡:内容整体下移 27mm(横版才不被切)+ 二维码靠右不居中', async () => {
  await printProductCards([{ 编码: 'YJ-TS-004', 规格: '44.1*28.7*215.5' }])
  const html = captured.html
  assert.match(html, /\.card\{[^}]*padding:27mm 5mm 5mm 5mm/, '顶部留 27mm:横版时页面顶部 25mm 会落在纸外')
  assert.match(html, /\.card\{[^}]*display:flex/, '卡面用 flex 竖列')
  assert.match(html, /\.card\{[^}]*flex-direction:column/, '字段在上、二维码在下')
  assert.ok(!/\.card\{[^}]*align-items:center/.test(html), '不再整体居中(用户不要二维码在正中)')
  assert.match(html, /\.card \.qr\{[^}]*align-self:flex-end/, '二维码靠右')
  assert.match(html, /\.card \.qr\{[^}]*margin:4mm 8mm 0 0/, '距最后一行 4mm、右边内缩 8mm')
  assert.match(html, /\.card \.qr\{[^}]*width:20mm;height:20mm/, '码尺寸仍 20×20mm')
  assert.ok(!/\.card \.qr\{[^}]*position:absolute/.test(html), '不再绝对定位')
})

test('商品档案旧调用(仅 编码/规格):可选键留空手填,行为不变', async () => {
  const sent = await printProductCards([{ 编码: 'YJ-TS-004', 规格: '44.1*28.7*215.5' }])
  assert.equal(sent, true)
  const html = captured.html
  assert.ok(html.includes('YJ-TS-004'), '物料编码仍在')
  assert.ok(/订单编号：<\/span><span class="v"><\/span>/.test(html), '订单编号留空(横线手填)')
  assert.ok(/数　　量：<\/span><span class="v"><\/span>/.test(html), '数量留空')
  assert.ok(/批　　次：<\/span><span class="v"><\/span>/.test(html), '批次留空')
  assert.ok(!html.includes('undefined'), '不得漏出 undefined')
  // 二维码内容:不带批号(商品档案行)=公司代码@物料编码 两段式
  assert.equal(productCardQrText({ 编码: 'XH-SX80250SX' }), '0@XH-SX80250SX', '不带批号两段式')
})

test('过长值(45字供应商/长规格):完整输出不断链,由 CSS 折行兜底', async () => {
  const long = '深圳市陶氏水处理设备技术开发有限公司惠州分公司第一事业部'
  const sent = await printProductCards([{ 编码: 'YJ-TS-004', 规格: '44.1*28.7*215.5', 供应商名称: long }])
  assert.equal(sent, true)
  const html = captured.html
  assert.ok(html.includes(long), '超长供应商名称应完整输出(折行交给 CSS word-break)')
  assert.ok(!html.includes('undefined'), '不得漏出 undefined')
})

test('空行/无编码行:直接返回 false,不开打印窗', async () => {
  assert.equal(await printProductCards([]), false)
  assert.equal(await printProductCards([{ 规格: '无编码行' }]), false)
})

// ── 2026-11-24 用户口径「标识卡的二维码要带每箱数量」────────────────────────────────
//   码 = 公司代码@物料编码@批号@每箱数量(第 4 段);没填每箱数量的老入口(商品档案/采购入库单)仍是 2/3 段。
const qrMod = await import('qrcode')
const qrToDataURL = qrMod?.toDataURL || qrMod?.default?.toDataURL
/** 期望的二维码 data URL(与 print-formats 内部同参数调用,qrcode 出图是确定性的) */
const qrDataUrl = (text) => qrToDataURL(text, { margin: 1, errorCorrectionLevel: 'M' })

test('标识卡二维码:带每箱数量时补第 4 段(公司代码@物料编码@批号@每箱数量)', () => {
  assert.equal(productCardQrText({ 编码: 'YJ-KBL-028', 批次: '20261021', 每箱数量: 200 }),
    '0@YJ-KBL-028@20261021@200', '四段式:第 4 段=每箱数量')
  assert.equal(productCardQrText({ 编码: 'YJ-KBL-028', 批次: '20261021' }), '0@YJ-KBL-028@20261021',
    '没填每箱数量 ⇒ 三段不变(老纸老码老口径)')
  assert.equal(productCardQrText({ 编码: 'YJ-KBL-028', 批次: '20261021', 每箱数量: 0 }), '0@YJ-KBL-028@20261021',
    '0=历史打印单未填 ⇒ 不加第 4 段')
  assert.equal(productCardQrText({ 编码: 'X-1', 批次: 'B-1', 每箱数量: 12.5 }), '0@X-1@B-1@12.5',
    'kg 类物料的每箱数量带小数,按原值印')
  assert.equal(productCardQrText({ 编码: 'YJ-KBL-028', 每箱数量: 200 }), '0@YJ-KBL-028',
    '无批号时不补第 4 段 —— 否则每箱数量会占掉第 3 段被扫码端当成批号')
})

test('打印标识卡:每箱数量真的进了纸上那个二维码(不只是算了个字符串)', async () => {
  await printProductCards([{
    编码: 'YJ-KBL-028', 规格: '13*36cm', 数量: 200, 批次: '20261021', 每箱数量: 200,
    订单编号: 'YJ-20261116-03', 供应商名称: '惠州市康佰利包装材料有限公司',
  }])
  const html = captured.html
  assert.ok(/数　　量：<\/span><span class="v">200/.test(html), '卡面数量 = 每箱数量(2026-11-11 口径不变)')
  assert.ok(html.includes(await qrDataUrl('0@YJ-KBL-028@20261021@200')),
    '纸上二维码 = 0@物料编码@批号@每箱数量')
  // 不带每箱数量时仍印三段码(回归)
  await printProductCards([{ 编码: 'YJ-KBL-028', 批次: '20261021' }])
  assert.ok(captured.html.includes(await qrDataUrl('0@YJ-KBL-028@20261021')), '无每箱数量 ⇒ 三段码不变')
})

// ═══ 仓位标识卡(WHLOC 仓位档案「二维码标签」,2026-09-28 建为库位卡,2026-10-08 库位→仓位):同款 75×100mm,卡面只放仓位字段 ═══

test('仓位标识卡:卡面=仓库/仓位地址/仓位编码,二维码=仓库编码@仓位编码(固定两段)', async () => {
  const sent = await printLocationCards([{ 仓库: '原料仓', 仓库编码: 'CK01', 仓位地址: 'A区3排2层', 仓位编码: 'KW-0001' }])
  assert.equal(sent, true)
  const html = captured.html
  assert.ok(/class="lb">仓　　库：/.test(html), '仓库字段标签(四字对齐)')
  assert.ok(/仓　　库：<\/span><span class="v">原料仓/.test(html), '仓库值填充')
  assert.ok(/仓位地址：<\/span><span class="v">A区3排2层/.test(html), '仓位地址填充')
  assert.ok(/仓位编码：<\/span><span class="v">KW-0001/.test(html), '仓位编码填充')
  assert.ok(/data:image\/png/.test(html), '二维码应生成 data URL')
  // 卡面不含商品标识卡字段(用户口径:仓位卡只服务定位)
  for (const absent of ['订单编号', '供应商名称', '物料编码', '物料规格', '数　　量', '批　　次', '生产日期'])
    assert.ok(!html.includes(absent), `卡面不得出现商品字段:${absent}`)
  // 二维码内容:固定两段,顺序 仓库编码@仓位编码(2026-10-18 用户口径:地址含中文且会漂,不再进码)
  assert.equal(locationCardQrText({ 仓库: '原料仓', 仓库编码: 'CK01', 仓位地址: 'A区3排2层', 仓位编码: 'KW-0001' }),
    'CK01@KW-0001', '两段式(首段=仓库编码,不是仓库名称;地址不进码)')
  assert.equal(locationCardQrText({ 仓库: '原料仓', 仓位地址: 'A区3排2层', 仓位编码: 'KW-0001' }),
    '@KW-0001', '无仓库编码=空首段(仓库名称不进二维码)')
})

test('仓位二维码:空段保留占位(缺仓位编码=仓库编码@),不静默丢段', () => {
  assert.equal(locationCardQrText({ 仓库编码: 'CK02' }), 'CK02@')
})

test('仓位标识卡:空行/无编码行 直接返回 false', async () => {
  assert.equal(await printLocationCards([]), false)
  assert.equal(await printLocationCards([{ 仓库: '原料仓', 仓位地址: '无编码行' }]), false)
})

const PU_DOC = {
  单据编号: 'PO-2026-09-0001', 单据日期: '2026-09-28', 供应商编码: 'GYS001',
  供应商: '深圳市陶氏水处理设备技术开发有限公司', 付款方式: '月结30天',
}
const PU_LINES = [
  { 物料编码: 'M-001', 物料名称: '物料A', 规格型号: 'Φ20', 单价: 1.5, 单位: '支', 数量: 10, 金额: 15, 预计到货日期: '2026-10-01', '税率%': 13, 备注: '' },
  { 物料编码: 'M-002', 物料名称: '物料B', 规格型号: 'Φ25', 单价: 2, 单位: '支', 数量: 5, 金额: 10, 备注: '加急' },
]

test('打印订单无金额 = 送货单(2026-11-11 用户口径:报表名改送货单、下方不写供方/需方)', async () => {
  await printPuOrderNoAmount(PU_DOC, PU_LINES)
  const html = captured.html
  // ① 标题改名
  assert.ok(html.includes('<h1>送货单</h1>'), '标题=送货单(2026-11-11 改名)')
  assert.ok(!html.includes('银嘉采购订单'), '不得再出现旧标题「银嘉采购订单」')
  // ② 下方不再有供方/需方签章框
  assert.ok(!html.includes('供　方'), '送货单不印「供　方」框')
  assert.ok(!html.includes('需　方'), '送货单不印「需　方」框')
  assert.ok(!html.includes('class="sign"'), '签章框整块不出现')
  // ③ 其余与采购订单同款
  assert.ok(html.includes('付款方式') && html.includes('是否含税'), '信息区保留')
  assert.ok(html.includes('注意事项：'), '注意事项块保留')
  // 2026-12-16 用户口径「供应商打印无金额送货单的时候不要交期要求那一行,有金额那一行保持不变」
  assert.ok(!html.includes('<th>交期要求</th>'), '送货单行表不再有「交期要求」列(2026-12-16)')
  assert.ok(html.includes('加急'), '备注列')
  assert.ok(/总　计<\/td><td class="r">15<\/td><td><\/td>/.test(html), '总计=仅数量合计(15),无金额单元格')
})

test('打印订单无金额:仍不带金额列(单价/小计不出现)', async () => {
  await printPuOrderNoAmount(PU_DOC, PU_LINES)
  const html = captured.html
  assert.ok(!html.includes('<th>单价</th>'), '不得有单价列')
  assert.ok(!html.includes('<th>小计</th>'), '不得有小计列')
})

async function checkDeliveryQr(html, text) {
  const expected = await QRCode.toDataURL(text, { margin: 4, errorCorrectionLevel: 'M' })
  assert.equal(html.match(/class="hdqr"/g)?.length, 1)
  assert.ok(html.includes(`</div><img class="hdqr" src="${expected}" alt=""/></div><table`), '全部落纸行编码为一个页头码')
}

test('送货单页头按实际明细出码，空行和有金额采购订单不出码', async () => {
  await printPuOrderNoAmount(PU_DOC, [...PU_LINES, null, { 备注: '空行' }])
  await checkDeliveryQr(captured.html, 'PO-2026-09-0001@M-001@10;PO-2026-09-0001@M-002@5')
  await printPuOrderNoAmount({ 单号: 'A' }, [{ 物料编码: 'M', 数量: '1.2500', 赠品数量: 2 }], { paper: 'ROLL241' })
  await checkDeliveryQr(captured.html, 'A@M@1.25;A@M@2')
  await printPuOrderNoAmount(PU_DOC, [])
  assert.ok(!captured.html.includes('<img'))
  printPuOrder(PU_DOC, PU_LINES)
  assert.ok(!captured.html.includes('<img'))
})

test('送货单超出单码容量时返回打印失败，避免静默打印无码单据', async () => {
  const before = captured.printed
  const rows = [{ 物料编码: 'x'.repeat(3100), 数量: 1 }]
  assert.equal(await printPuDeliveryNoteMerged(PU_DOC, rows), false)
  assert.equal(captured.printed, before)
})

// ── 2026-12-16 用户口径「供应商打印无金额送货单的时候不要交期要求那一行,有金额那一行保持不变」──
//   送货单(单张 + 合单)行表去掉「交期要求」列(原来印 行.预计到货日期 / 单头交货日期);
//   有金额版(printPuOrder = 银嘉采购订单)一字不动。
//   ⚠ 不能用 `html.includes('交期要求')` 判空:注意事项第 1 条本来就写着「视为同意我方交期要求」,
//      两个版式都有那段固定条款 ⇒ 一律按**表头单元格** `<th>交期要求</th>` 断言。
test('送货单(单张 + 合单)去掉「交期要求」列;有金额的采购订单保持不变(2026-12-16)', async () => {
  await printPuOrderNoAmount(PU_DOC, PU_LINES)
  let html = captured.html
  assert.ok(!html.includes('<th>交期要求</th>'), '单张送货单表头没有「交期要求」列')
  assert.ok(!html.includes('2026-10-01'), '行上的预计到货日期也不再印(不只是删标题)')
  assert.equal((html.match(/<th>/g) || []).length, 6,
    '表头 6 列 = 物料编码/物料名称/粉料规格及要求/单位/数量/备注')
  assert.ok(/<tr class="sum"><td colspan="4" class="c">总　计<\/td><td class="r">15<\/td><td><\/td><\/tr>/.test(html),
    '合计行 6 格与表头对齐(少一列后不能还留两格空)')
  // 补空行也要跟着减:还按老的 7 格补,纸上会多出一格边框
  assert.ok((html.match(/<tr><td>&nbsp;<\/td>(?:<td><\/td>){5}<\/tr>/g) || []).length >= 1,
    '补空行 6 格')

  await printPuDeliveryNoteMerged(PU_DOC, [{ ...PU_LINES[0], 来源订单号: 'PO-2026-09-0001' }])
  html = captured.html
  assert.ok(!html.includes('<th>交期要求</th>'), '合单送货单同样没有「交期要求」列')
  assert.equal((html.match(/<th>/g) || []).length, 7,
    '合单表头 7 列 = 订单编号 + 单张那 6 列')
  assert.ok(/<tr class="sum"><td colspan="5" class="c">总　计<\/td><td class="r">10<\/td><td><\/td><\/tr>/.test(html),
    '合单合计行 7 格与表头对齐')
  assert.ok((html.match(/<tr><td>&nbsp;<\/td>(?:<td><\/td>){6}<\/tr>/g) || []).length >= 1,
    '合单补空行 7 格')

  // 有金额版(银嘉采购订单)**保持不变**:列还在、日期照印、合计行格数不变
  printPuOrder(PU_DOC, PU_LINES)
  html = captured.html
  assert.ok(html.includes('<th>交期要求</th>'), '有金额版仍保留「交期要求」列')
  assert.ok(html.includes('2026-10-01'), '有金额版仍印行上的预计到货日期')
  assert.equal((html.match(/<th>/g) || []).length, 9, '有金额版仍是 9 列')
})

// ── 2026-12-11 用户口径「把待办完成」= `打印加固与多打印机适配-20261209.md` §六 的两条 ──
//   ① **右侧打不全**:纸比 A4 窄(联单纸 / 驱动吃掉几十毫米)时,抬头两列 grid 的填写位写死
//      `.info .v{min-width:180px}` 把整张单的最小版面撑到 **582px ≈ 154mm**,纸边直接把右边裁掉
//      (打印不会折行、也不会加第 2 页)。⇒ 窄纸下把这些硬最小宽放开(宽纸/A4 一字不动)。
//   ② **241×140 联单版式**:纸型选项早就有,但只换页框没排版面 ⇒ 选联单等于把 A4 版式塞进 140mm 高的纸,
//      一单要出 2~3 张。⇒ 新增压缩档(`@page{size:241mm 140mm;margin:4mm}` + 抬头单行化 + 行表紧排),
//      「抬头 + 行表 + 注意事项(+供/需签章框)」一张联单出完。
//   实测(printToPDF,preferCSSPageSize):送货单/合单/采购订单联单档都 **1 页 241×140mm**;
//   内容高 89.2 / 93.4 / 112.2mm(可印 132mm);窄纸 140mm 时横向溢出 53px → **0**。
//   数据与复跑脚本见 docs/development/送货单联单版式与窄纸兜底-20261211.md。
test('窄纸兜底:只对窄版面放开抬头的硬最小宽,A4 口径原样保留', async () => {
  await printPuOrderNoAmount(PU_DOC, PU_LINES)
  const html = captured.html
  assert.ok(html.includes('@media print and (max-width:700px)'), '兜底样式只挂在窄纸媒体查询里')
  const block = html.slice(html.indexOf('@media print and (max-width:700px)'))
  assert.ok(block.includes('grid-template-columns:repeat(2,minmax(0,1fr))'), '抬头两列可收缩(minmax(0,1fr))')
  assert.ok(block.includes('.info .v,.info .v.s{display:inline;min-width:0'), '填写位在窄纸上不再有 180px 硬最小宽')
  // 宽纸必须一字不动:原规则还在,兜底只是在窄纸里覆盖它
  assert.ok(html.includes('.info .v{display:inline-block;min-width:180px'), 'A4 的填写位口径保留(180px 下划线)')
  assert.ok(html.indexOf('@media print and (max-width:700px)') > html.indexOf('.info .v{display:inline-block'),
    '兜底写在原规则之后(同级后写者胜)')
})

test('241×140 联单:纸型选联单才追加压缩档;不选一个字节不进纸面', async () => {
  await printPuOrderNoAmount(PU_DOC, PU_LINES)
  assert.ok(!captured.html.includes('size:241mm 140mm'), '默认(自动/A4)不出现联单纸型')
  assert.ok(!captured.html.includes('class="lian"'), 'A4 档行表不带 lian 类(纸面 HTML 与加固前逐字一致)')

  await printPuOrderNoAmount(PU_DOC, PU_LINES, { paper: 'ROLL241' })
  let html = captured.html
  assert.ok(html.includes('@page{size:241mm 140mm;margin:4mm}'), '联单纸型 = 241×140、边距 4mm')
  assert.ok(html.includes('<table class="lian">'), '联单行表带 lian 类 ⇒ table-layout:auto(规格列按内容吃宽)')
  assert.ok(html.includes('table.lian{table-layout:auto}'), '确实声明了自动列宽(等分会把规格串挤成两行)')
  assert.ok(html.indexOf('size:A4 portrait') < html.indexOf('size:241mm 140mm'),
    '联单档必须排在 A4 段之后(同级 @page 后写者胜,否则还是 A4)')
  assert.ok(html.includes('.info .v,.info .v.s{display:inline;min-width:0'), '抬头填写位内联化(省高度且不撑纸边)')
  assert.ok(!html.includes('text-overflow'), '抬头长值不许省略号截断(供应商名称/单号是业务事实)')
  assert.ok(html.includes('.notes{') && html.includes('font-size:10px'), '注意事项 10px(12px 会溢出 132mm)')
  assert.ok(/th,td\{padding:3px 4px;font-size:12px\}/.test(html), '正文仍是 12px —— 不许为了塞下联单又退回 11px')
  assert.ok(html.includes('page-break-inside:avoid'), '续页时一行不许被劈成两半')
  // 结构/列数不因换纸型而变
  assert.equal((html.match(/<th>/g) || []).length, 6, '联单仍是 6 列')

  // 采购订单(有签章框)= 同一套压缩档,签章框压到 20mm 才装得进 140mm
  printPuOrder(PU_DOC, PU_LINES, { paper: 'ROLL241' })
  html = captured.html
  assert.ok(html.includes('@page{size:241mm 140mm;margin:4mm}'), '采购订单联单同样 241×140')
  assert.ok(html.includes('.sign .box{min-height:20mm'), '签章框压到 20mm(不删,签字位还留着)')
  assert.equal((html.match(/<th>/g) || []).length, 9, '采购订单仍是 9 列')

  // 合单送货单(7 列 + 抬头「订单编号」整串):同样的纸型与压缩档
  await printPuDeliveryNoteMerged(PU_DOC, [{ ...PU_LINES[0], 来源订单号: 'PO-2026-09-0001' }], { paper: 'ROLL241' })
  html = captured.html
  assert.ok(html.includes('@page{size:241mm 140mm;margin:4mm}'), '合单送货单联单同样 241×140')
  assert.ok(html.includes('.info .v.w{display:block;min-width:0'), '合单抬头多单号仍整格换行(不被撑出纸边)')
  assert.equal((html.match(/<th>/g) || []).length, 7, '合单仍是 7 列')
  await printPuDeliveryNoteMerged(PU_DOC, PU_LINES, { paper: 'ROLL241P' })
  assert.ok(captured.html.includes('@page{size:140mm 241mm;margin:4mm}'), '联单纵向交换宽高')
  assert.ok(captured.html.includes('<table class="lian">'), '纵向保留联单紧凑版式')
  assert.ok(!captured.html.includes('size:241mm 140mm'), '纵向不能残留横向尺寸')
})

// ── 2026-12-07 用户口径「赠品单独占一行」:赠品不占列,同物料拆成独立一行(备注带「赠品」) ──
test('送货单:赠品单独占一行(不再多一列),合计只并入数量;没有赠品老纸面一字不变', async () => {
  await printPuOrderNoAmount(PU_DOC, [
    { ...PU_LINES[0], 赠品数量: 2 },
    { ...PU_LINES[1], 赠品数量: 0 },
  ])
  let html = captured.html
  assert.ok(!html.includes('<th>赠品数量</th>'), '赠品不再占一列')
  assert.ok(html.includes('<td>赠品</td>'), '赠品行独立一行,备注带「赠品」')
  assert.ok(/总　计<\/td><td class="r">17<\/td><td><\/td>/.test(html), '总计 = 数量 15 + 赠品 2（并入数量）')
  assert.ok(!html.includes('<th>小计</th>'), '送货单仍无金额列')

  await printPuOrderNoAmount(PU_DOC, PU_LINES)
  html = captured.html
  assert.ok(!html.includes('赠品'), '没有赠品 ⇒ 纸面不出现「赠品」')
  assert.ok(/总　计<\/td><td class="r">15<\/td><td><\/td>/.test(html), '合计行与改动前一致')
})

// ── 2026-12-07 用户口径「无金额打印(送货单)也要有和合单生单一样的功能」:N 张单出**一张**纸 ──
test('合单送货单:N 张订单合成一张纸,二维码逐行使用来源订单号，赠品独立编码', async () => {
  const before = captured.printed
  const doc = { 单据编号: 'PO-A、PO-B', 单据日期: '2026-12-07', 供应商编码: 'YJ-XH', 供应商: '福建鑫恒碳业有限公司' }
  const lines = [
    { 来源订单号: 'PO-A', 物料编码: 'A-1', 物料名称: '料A', 规格型号: 'X', 单位: 'kg', 数量: 5, 赠品数量: 2, 预计到货日期: '2026-12-08', 备注: '' },
    { 来源订单号: 'PO-B', 物料编码: 'B-1', 物料名称: '料B', 规格型号: '', 单位: '个', 数量: 10, 赠品数量: 0, 备注: '' },
  ]
  const ok = await printPuDeliveryNoteMerged(doc, lines)
  assert.equal(ok, true, '已交给打印层')
  assert.equal(captured.printed, before + 1, '整张合单只 window.print 一次')
  const html = captured.html
  assert.ok(html.includes('<h1>送货单</h1>'), '标题仍是送货单')
  assert.ok(html.includes('<th>订单编号</th>'), '合单多一列「订单编号」(行上是来源单号)')
  assert.ok(!html.includes('<th>赠品数量</th>'), '赠品不再占一列')
  assert.ok(html.includes('<td>赠品</td>'), '赠品单独占一行,备注带「赠品」')
  assert.ok(html.includes('PO-A') && html.includes('PO-B'), '两个来源单号都印在行上')
  assert.ok(html.includes('合单张数'), '抬头注明合单张数')
  assert.ok(/总　计<\/td><td class="r">17<\/td><td><\/td>/.test(html), '合计 = 数量 15 + 赠品 2')
  await checkDeliveryQr(html, 'PO-A@A-1@5;PO-A@A-1@2;PO-B@B-1@10')
  assert.ok(!html.includes('undefined'), '不得漏出 undefined')
})

test('打印采购订单:供方单位名称带入供应商名称 + 需方联系人/联系方式按 opts.buyer 印(2026-11-11)', () => {
  printPuOrder(PU_DOC, PU_LINES, { buyer: { 联系人: '李文', 联系方式: '13800001111' } })
  const html = captured.html
  assert.ok(html.includes('<h1>银嘉采购订单</h1>'), '有金额版标题仍是银嘉采购订单')
  assert.ok(html.includes('供　方') && html.includes('需　方'), '有金额版保留供/需方签章框')
  assert.ok(html.includes(`单位名称：${PU_DOC['供应商']}`), '供方单位名称 = 本单供应商名称(不再留空)')
  assert.ok(html.includes('联 系 人：李文') && html.includes('联系方式：13800001111'),
    '需方联系人/联系方式 = 打印前弹窗选的那一组')
  assert.ok(!html.includes('孙郝聪'), '传了 buyer 就不再用公司默认那组')
})

test('打印采购订单:没传 buyer 时用公司默认那组(老纸不变)', () => {
  printPuOrder(PU_DOC, PU_LINES)
  const html = captured.html
  assert.ok(html.includes('联 系 人：孙郝聪') && html.includes('联系方式：13718162430'),
    '未传 buyer ⇒ 回落 COMPANY.buyer(历史行为)')
})

test('打印采购订单回归:抽取公共版式块后仍保留金额列(输出不变)', () => {
  printPuOrder({
    单据编号: 'PO-2026-09-0001', 单据日期: '2026-09-28', 供应商编码: 'GYS001',
    供应商: '某供应商', 付款方式: '月结30天',
  }, [{ 物料编码: 'M-001', 物料名称: '物料A', 规格型号: 'Φ20', 单价: 1.5, 单位: '支', 数量: 10, 金额: 15, '税率%': 13, 备注: '' }])
  const html = captured.html
  assert.ok(html.includes('<h1>银嘉采购订单</h1>'), '订单标题不变')
  assert.ok(html.includes('<th>单价</th>') && html.includes('<th>小计</th>'), '订单版式仍含单价/小计列')
  assert.ok(html.includes('是否含税'), '订单版式仍含是否含税')
  assert.ok(html.includes('付款方式'), '订单版式仍含付款方式')
})

// ── 采购订单打印弹窗(2026-11-07):勾选打印 + 填写数量 + 打印记录 ──────────────────
// 用户口径「两个报表一个有金额,一个没有金额,需要能够在打印报表的时候编辑(像打印材料码的编辑一样),
// 要可以勾选打印和填写数量」+「弹窗有对已经打印的做记录吗」⇒ 选「像材料码那样」:
// 落纸行由服务端按订单行重算并落快照(PuPrintService),弹窗用**返回的落纸行**出纸(记录=纸同源);
// 小计口径的前端预览单测见 core/panel/puPrintAmount.test.js。这里只钉住两个版式都把结果原样落纸、
// 且返回 true = 已交给打印层(弹窗据此决定要不要撤销刚落的打印记录)。
const PU_EDIT_LINES = [
  { id: 11, 行号: '1', 物料编码: 'M-001', 物料名称: '物料A', 单位: '支', 数量: 10, 单价: 1.5, 金额: 15 },
  // 带折扣的行:金额(80) ≠ 单价×数量(100) —— 没改数量时必须原样落纸
  { id: 12, 行号: '2', 物料编码: 'M-002', 物料名称: '物料B', 单位: '支', 数量: 10, 单价: 10, 金额: 80 },
]

test('打印采购订单/无金额版:返回 true = 已交给页面内打印层(弹窗据此决定保留/撤销打印记录)', async () => {
  const doc = { 单据编号: 'PO-EDIT-1', 供应商: '某供应商' }
  assert.equal(printPuOrder(doc, PU_EDIT_LINES), true, '有金额版返回 true')
  assert.equal(await printPuOrderNoAmount(doc, PU_EDIT_LINES), true, '无金额版返回 true(异步:要先算二维码)')
  const html = captured.html
  assert.ok(html.includes('M-001') && html.includes('M-002'), '两行都在纸面上')
})


// ── 成型车间排单计划(2026-10-31) ────────────────────────────────────────────
// 用户口径「需要能打出这样的报表形式,就在当前工单排产处实现,不需要根据产线处理」⇒
//   版式照纸表:客户等级/客户名称/产品编号/型号/成型车间/订单数量/生产计划数量/工序未报工量/实际完成数量/
//   成型交期/成型交期紧迫度/7天/15天/大于15/日期列(=日计划)。纯函数 schedPlanSheetHtml 可直接断言。
//   2026-11-19 用户口径「顺序按照订单数量,生产计划数量,未完成总数,实际完成数量」⇒ 四列按此固定顺序。

test('planSheetDates:从今天起取 5 天(纸表也就 3~5 天);今天以后没有就退化取最后几天', () => {
  const dates = ['2026-10-20', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03',
    '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09']
  assert.deepEqual(planSheetDates(dates, '2026-10-31'), ['2026-10-31', '2026-11-01', '2026-11-02',
    '2026-11-03', '2026-11-04'], '从今天起 5 天(过去日期不印)')
  assert.deepEqual(planSheetDates(['2026-10-01', '2026-10-02'], '2026-10-31'), ['2026-10-01', '2026-10-02'],
    '全是过去日期时退化取最后几天(否则一张空表)')
  assert.deepEqual(planSheetDates([], '2026-10-31'), [])
})

// ── 2026-11-04 用户口径:「打印的就按这些勾选的表中最前面的日期到最后的一个日期就行」──────────
//    日期列 = 勾选行的日计划从最早 → 最晚(连续、含中间空列),不再锚定"今天"。纯函数直测。
test('planSheetDatesFromRows:勾选行 最前日期→最后日期,连续补空列,历史日期不再被切掉', () => {
  const rows = [
    { 日计划: { '2026-10-29': 2000, '2026-10-30': 2000, '2026-10-31': 2000 } },
    { 日计划: { '2026-10-30': 223, '2026-11-07': 222 } },
  ]
  assert.deepEqual(planSheetDatesFromRows(rows, '2026-11-04', 5),
    ['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02',
      '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'],
    '10-29~11-07 连续 10 天(中间 11-01~11-06 没计划的也留列)')
  assert.deepEqual(planSheetDatesFromRows([{ 日计划: { '2026-11-04': 0 } }], '2026-11-04', 5),
    ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'],
    '勾选行一个非零计划都没有 ⇒ 退回今天起 5 天(不打出没有日期列的空表)')
  assert.deepEqual(planSheetDatesFromRows([{ 日计划: { '2026-11-04': 3 } }], '2026-11-04', 5),
    ['2026-11-04'], '只有一天 ⇒ 只出 1 列')
  assert.deepEqual(planSheetDatesFromRows([], '2026-11-04', 3),
    ['2026-11-04', '2026-11-05', '2026-11-06'], '没有行 ⇒ 兜底窗口')
})

test('planSheetDatesFromRows:跨度超上限时截成最近 MAX_SHEET_DAYS 天(防脏数据撑爆纸面)', () => {
  const rows = [{ 日计划: { '2026-01-01': 1, '2026-12-31': 1 } }]
  const ds = planSheetDatesFromRows(rows, '2026-11-04', 5)
  assert.equal(ds.length, MAX_SHEET_DAYS, '最多 31 列')
  assert.equal(ds[ds.length - 1], '2026-12-31', '保留最新那段(结尾 = 最后一个计划日)')
  assert.equal(ds[0], ymdAddDays('2026-12-31', -(MAX_SHEET_DAYS - 1)))
})

test('planSheetWindow/ymdAddDays:连续窗口、跨月、非法输入', () => {
  assert.deepEqual(planSheetWindow('2026-10-30', 5),
    ['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03'], '跨月')
  assert.deepEqual(planSheetWindow('2026-02-26', 4),
    ['2026-02-26', '2026-02-27', '2026-02-28', '2026-03-01'], '平年跨月')
  assert.deepEqual(planSheetWindow('', 5), [], '非法起始 ⇒ 空')
  assert.equal(planSheetWindow('2026-11-04', 99).length, MAX_SHEET_DAYS, '天数夹到上限')
  assert.equal(ymdAddDays('2026-11-04', -3), '2026-11-01')
  assert.equal(ymdAddDays('bad', 1), '')
})

test('schedPlanSheetHtml:纸表列齐全 + 日期列 = 各行日计划', async () => {
  const rows = [{
    客户等级: '', 客户: '张莉', 加工单号: 'GD-2026-10-0226-1', 工单行号: 1, 公司代码: '0',
    物料编码: 'S031-3', 规格型号: '28*12*178', 生产线: '1号机',
    未交量: 10, 排产数量: 10, 当前工序完工量: 0,
    // 2026-11-13 新增「订单数量」列:老数据没有 订单数量 键 ⇒ 印 需求数量 兜底
    需求数量: 200,
    交期: '2026-11-05', 交期紧迫度: 5, '7天已排': 10, '15天已排': 10, '大于15天已排': 0,
    日计划: { '2026-10-31': 2, '2026-11-01': 2, '2026-11-05': 3 },
  }]
  // 2026-11-04 起标题/车间列头按工序产线动态 ⇒ 显式传 shop=成型,保持原纸表版式断言
  const html = await schedPlanSheetHtml(rows, ['2026-10-31', '2026-11-01', '2026-11-05'], { today: '2026-10-31', shop: '成型' })
  // 2026-11-05 版式重排:长表头用**显式换行**(断点固定,不再出现「生产计划数/量」掉单字);
  //   表头 HTML 里就是 <br>,这里按最终表头逐字断言。
  for (const h of ['客户名称', '产品编号', '型号', '成型车间', '工序<br>未报工量',
    '生产计划<br>数量', '实际完成<br>数量', '成型交期', '成型交期<br>紧迫度', '7天', '15天', '大于15']) {
    assert.ok(html.includes('>' + h + '</th>'), '表头应含 ' + h)
  }
  // 2026-11-13 用户口径「所有生产工单排单计划增加订单数量这个字段」;
  //   2026-11-19 用户口径固定四列顺序:订单数量 → 生产计划数量 → 工序未报工量 → 实际完成数量。
  assert.ok(html.includes('>订单数量</th>'), '表头应含 订单数量')
  const iOrder = html.indexOf('>订单数量</th>')
  const iPlan = html.indexOf('>生产计划<br>数量</th>')
  const iUnreported = html.indexOf('>工序<br>未报工量</th>')
  const iActual = html.indexOf('>实际完成<br>数量</th>')
  assert.ok(iOrder >= 0 && iOrder < iPlan && iPlan < iUnreported && iUnreported < iActual,
    '列顺序:订单数量 → 生产计划数量 → 工序未报工量 → 实际完成数量')
  assert.ok(html.includes('<td class="r">200</td>'), '订单数量为空时退回 需求数量(200)照印,不是空列')
  // 2026-11-04 用户口径「客户等级这个列下不存在数据就默认隐藏了」:该行客户等级为空 ⇒ 不印这一列
  assert.ok(!html.includes('>客户等级</th>'), '客户等级全空 ⇒ 默认隐藏该列')
  // 有值时才印(甲/乙/丙…)——用同一行补一个非空等级再生成一次
  const rowsWithGrade = [{ ...rows[0], 客户等级: '甲' }]
  const html2 = await schedPlanSheetHtml(rowsWithGrade, ['2026-10-31'], { today: '2026-10-31', shop: '成型' })
  assert.ok(html2.includes('>客户等级</th>'), '有值 ⇒ 客户等级列照印')
  assert.ok(/>甲</.test(html2), '等级值要印出来')
  assert.ok(html.includes('10月31日') && html.includes('11月5日'), '日期列头用 月日 写法')
  assert.ok(html.includes('张莉') && html.includes('S031-3') && html.includes('28*12*178') && html.includes('1号机'))
  assert.ok(/>10</.test(html), '工序未报工量/排产数量应出现')
  assert.ok(html.includes('@page{size:A4 landscape'), '横向 A4')
  assert.ok(html.includes('成型车间排单计划'), '标题')
  // 2026-11-01 用户口径「不是两张纸,当前同一行融合起来」:单据编号 + 二维码都在同一行里
  assert.ok(html.includes('>单据编号</th>'), '同一行带单据编号列')
  assert.ok(html.includes('GD-2026-10-0226-1'), '单据编号值在行里')
  assert.ok(html.includes('>二维码</th>') && /data:image\/png/.test(html), '同一行带二维码')
  assert.ok(!html.includes('成型生产任务单'), '不再另起一张任务单')
})

// 2026-11-13 用户口径:排单计划纸表加「订单数量」列。
//   取数口径 = `订单数量 ?? 需求数量`:工单行自己有订单数量(plang.xq_sl)就用它,
//   没有(老数据/老接口没回这个键)才退回需求数量 —— 绝不打出空列。
test('schedPlanSheetHtml:订单数量列 — 有订单数量取它,没有退回需求数量', async () => {
  const base = {
    客户: 'A', 加工单号: 'GD-ORD-1', 工单行号: 1, 公司代码: '0', 物料编码: 'S031-3',
    规格型号: '28*12', 生产线: '1号机', 未交量: 10, 排产数量: 10, 当前工序完工量: 0,
    日计划: { '2026-10-31': 1 },
  }
  const withOrder = await schedPlanSheetHtml([{ ...base, 订单数量: 300, 需求数量: 200 }],
    ['2026-10-31'], { today: '2026-10-31', shop: '成型' })
  assert.ok(withOrder.includes('>订单数量</th>'), '订单数量为固定列(单行表头)')
  assert.ok(withOrder.includes('<td class="r">300</td>'), '有订单数量 ⇒ 印订单数量(不是需求数量)')
  assert.ok(!withOrder.includes('<td class="r">200</td>'), '有订单数量时不再印需求数量')

  const fallback = await schedPlanSheetHtml([{ ...base, 需求数量: 200 }], ['2026-10-31'], { today: '2026-10-31', shop: '成型' })
  assert.ok(fallback.includes('<td class="r">200</td>'), '没有订单数量 ⇒ 退回需求数量')

  const empty = await schedPlanSheetHtml([{ ...base }], ['2026-10-31'], { today: '2026-10-31', shop: '成型' })
  assert.ok(empty.includes('>订单数量</th>'), '订单数量是固定版式列:没有数据也照印表头(不留手写空格)')
  assert.ok(!empty.includes('undefined'), '两个键都没有 ⇒ 空格子,不得漏出 undefined')
})

// 2026-11-05 客户口径:「打印的就是打印的时候显示 3 天或者是 3 天 4 天,这样子我们自己可以去设置」
//   ⇒ 日期列 = 勾选行最早日期起,连续只印 N 天(默认 3,可设 1~10),不再印"最前→最后"的长表。
test('planSheetPrintDates:默认只印 3 天(从勾选行最早日期起),天数可设 1~10', () => {
  const rows = [{ 日计划: { '2026-10-29': 2000, '2026-10-30': 2000, '2026-11-07': 222 } }]
  assert.equal(PLAN_SHEET_DEFAULT_DAYS, 3, '默认 3 天')
  assert.deepEqual(planSheetPrintDates(rows, '2026-11-05'),
    ['2026-10-29', '2026-10-30', '2026-10-31'], '默认 3 天,从最早日期起')
  assert.deepEqual(planSheetPrintDates(rows, '2026-11-05', 4),
    ['2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'], '可设 4 天(第 4 天没计划也留空列)')
  assert.deepEqual(planSheetPrintDates(rows, '2026-11-05', 1), ['2026-10-29'], '最少 1 天')
  assert.equal(planSheetPrintDates(rows, '2026-11-05', 99).length, 10, '最多 10 天')
  assert.equal(planSheetPrintDates(rows, '2026-11-05', 'bad').length, 3, '非法天数 ⇒ 回默认 3 天')
  assert.deepEqual(planSheetPrintDates([], '2026-11-05'),
    ['2026-11-05', '2026-11-06', '2026-11-07'], '勾选行没有计划 ⇒ 今天起 3 天')
})

// 2026-11-04 用户口径「当前在不同的工序产线显示的这个工序名称也要不同」
//   ⇒ 纸表标题与「车间」列头(含交期两列)跟着工序产线变,不再一律「成型」。
test('排单计划:标题/车间列头按工序产线动态(成型/切炭/组装…),混打多工序退回通用', async () => {
  assert.equal(planSheetShop([{ 当前工序: '切炭' }, { 当前工序: '切炭' }]), '切炭', '行内唯一工序 ⇒ 切炭')
  assert.equal(planSheetShop([{ 当前工序: '成型' }, { 当前工序: '切炭' }]), '', '混打多工序 ⇒ 空(不冒充某个车间)')
  assert.equal(planSheetShop([{ 当前工序: '切炭' }], { shop: '组装' }), '组装', 'opts.shop 优先')
  assert.equal(planSheetShop([{ 生产线: '切炭(自动)', 生产车间: '切炭' }]), '切炭', '行内 生产车间 优先于工序')
  assert.equal(planSheetTitle('切炭'), '切炭车间排单计划')
  assert.equal(planSheetTitle('切炭车间'), '切炭车间排单计划', '车间名自带「车间」后缀时不得叠成「车间车间」')
  assert.equal(planSheetTitle(''), '排单计划', '车间未知 ⇒ 通用标题(不写死成型)')

  const row = (op, line) => ({
    客户: 'A', 加工单号: 'GD-' + op, 工单行号: 1, 公司代码: '0', 物料编码: 'S031-3',
    规格型号: '28*12', 生产线: line, 当前工序: op, 交期: '2026-11-05', 交期紧迫度: 3,
    未交量: 10, 排产数量: 10, 当前工序完工量: 0, 日计划: { '2026-10-31': 1 },
  })
  const cut = await schedPlanSheetHtml([row('切炭', '切炭(自动)')], ['2026-10-31'], { today: '2026-10-31' })
  assert.ok(cut.includes('切炭车间排单计划'), '切炭线标题应为 切炭车间排单计划')
  assert.ok(!cut.includes('成型车间排单计划'), '切炭纸不再出现「成型车间排单计划」')
  for (const h of ['切炭车间', '切炭交期', '切炭交期<br>紧迫度']) {
    assert.ok(cut.includes('>' + h + '</th>'), '切炭纸列头应含 ' + h)
  }
  assert.ok(!cut.includes('>成型交期</th>'), '切炭纸不应出现「成型交期」')
  assert.ok(cut.includes('切炭(自动)'), '车间列的值(产线)照常印')

  const asm = await schedPlanSheetHtml([row('组装', '组装(自动)')], ['2026-10-31'], { today: '2026-10-31' })
  assert.ok(asm.includes('组装车间排单计划') && asm.includes('>组装车间</th>'), '组装线同理')

  const mixed = await schedPlanSheetHtml([row('成型', '1号机'), row('切炭', '切炭(自动)')], ['2026-10-31'], { today: '2026-10-31' })
  assert.ok(mixed.includes('>排单计划</span>'), '混打多工序 ⇒ 通用标题「排单计划」')
  for (const h of ['生产车间', '交期', '交期<br>紧迫度']) {
    assert.ok(mixed.includes('>' + h + '</th>'), '混打 ⇒ 通用列头 ' + h)
  }

  // 真正出纸入口:浏览器标题(打印页眉/另存 PDF 的默认文件名)也随工序变
  const beforeTitle = documentTitleLog.length
  await printSchedPlanSheet([row('切炭', '切炭(自动)')], ['2026-10-31'], { today: '2026-10-31', dates: ['2026-10-31'] })
  assert.ok(documentTitleLog.slice(beforeTitle).includes('切炭车间排单计划'),
    '打印标题随工序:切炭车间排单计划(实际记录 ' + JSON.stringify(documentTitleLog.slice(beforeTitle)) + ')')
})

test('schedPlanSheetHtml:opts.dates = 勾选行 最前→最后(历史窗口照印);列多时表头改紧凑写法', async () => {
  const rows = [{
    客户: '张莉', 加工单号: 'GD-2026-10-0227', 工单行号: 1, 公司代码: '0', 物料编码: 'B-58-07',
    规格型号: '48*30*264.5', 生产线: '2号车间', 未交量: 6000, 排产数量: 6000, 当前工序完工量: 0,
    交期: '2026-10-31', 交期紧迫度: -4, '7天已排': 6000, '15天已排': 6000, '大于15天已排': 0,
    日计划: { '2026-10-29': 2000, '2026-10-30': 2000, '2026-10-31': 2000 },
  }]
  const dates = planSheetDatesFromRows(rows, '2026-11-04', 5)
  assert.deepEqual(dates, ['2026-10-29', '2026-10-30', '2026-10-31'], '历史 3 天')
  const html = await schedPlanSheetHtml(rows, [], { dates })
  for (const h of ['10月29日', '10月30日', '10月31日']) assert.ok(html.includes('>' + h + '</th>'), '历史日期列表头: ' + h)
  assert.ok(html.includes('>2000</td>'), '历史计划的量要印出来(不再被"今天"切掉)')
  // 10 列(>7)⇒ 紧凑表头 M/D + tooltip 带完整日期
  const wide = planSheetDatesFromRows([{ 日计划: { '2026-10-29': 1, '2026-11-07': 1 } }], '2026-11-04', 5)
  assert.equal(wide.length, 10)
  const h2 = await schedPlanSheetHtml([{ 客户: 'A', 加工单号: 'GD-2', 工单行号: 1, 公司代码: '0', 日计划: { '2026-10-29': 1 } }], [], { dates: wide })
  assert.ok(h2.includes('>10/29</th>'), '列多时表头用 M/D 紧凑写法')
  assert.ok(h2.includes('title="2026-10-29"'), '紧凑表头保留完整日期 tooltip')
})

// 2026-11-04 用户口径「这个当前二维码太小了」:二维码按物理尺寸出纸(52px≈13.8mm),不再跟着列数缩;
//   行数多时才适度收一点(48/44/38),保证一张 A4 装得下。
// 2026-11-05 版式重排:二维码列宽固定 5.5%,行高 = 二维码 + 8px 留白(最少 42px)。
test('schedPlanSheetHtml:二维码尺寸(行少 52px 不缩 / 行多 48→38px) + 底图 300px 打印清晰', async () => {
  const mk = (no) => ({ 客户: 'A', 加工单号: 'GD-' + no, 工单行号: 1, 公司代码: '0', 日计划: { '2026-10-29': 1 } })
  const h1 = await schedPlanSheetHtml([mk(1)], [], { dates: ['2026-10-29'] })
  assert.ok(h1.includes('td.qr img{width:52px;height:52px}'), '行少(≤5)⇒ 52px(≈13.8mm)')
  assert.ok(h1.includes('tbody tr{height:60px}'), '行高跟着二维码(52+8)')
  assert.ok(h1.includes('<col style="width:5.5%"/>'), '二维码列固定 5.5%')
  // 底图分辨率:PNG IHDR 的 width(偏移 16)应为 300 —— 打印才能清晰(以前 108px 放大发虚)
  const url = (h1.match(/src="(data:image\/png;base64,[^"]+)"/) || [])[1]
  assert.ok(url, '应带二维码图片')
  const png = Buffer.from(url.split(',')[1], 'base64')
  assert.equal(png.readUInt32BE(16), 300, '二维码底图 300px(打印等效 500+dpi)')

  const wide = planSheetDatesFromRows([{ 日计划: { '2026-10-29': 1, '2026-11-07': 1 } }], '2026-11-04', 5)
  const h2 = await schedPlanSheetHtml([mk(2)], [], { dates: wide })
  assert.ok(h2.includes('td.qr img{width:52px;height:52px}'), '10 列但只有 1 行 ⇒ 仍 52px')

  const mid = await schedPlanSheetHtml(Array.from({ length: 8 }, (_, i) => mk(i)), [], { dates: wide })
  assert.ok(mid.includes('td.qr img{width:48px;height:48px}'), '8 行 ⇒ 收到 48px')
  assert.ok(mid.includes('tbody tr{height:56px}'), '8 行 ⇒ 行高 56px')

  const many = Array.from({ length: 16 }, (_, i) => mk(i))
  const h3 = await schedPlanSheetHtml(many, [], { dates: wide })
  assert.ok(h3.includes('td.qr img{width:38px;height:38px}'), '16 行 ⇒ 收到 38px 保证一页')
  assert.ok(h3.includes('tbody tr{height:46px}'), '行高 46px(38+8)')
})

// 2026-11-05 版式重排(用户口径「不需要实现那么多天数,调整优化一下表格和设计,不需要那么窄」):
//   ① 日期列**先**按每天 6% 给(3 天 18%),剩余宽度全给固定列 —— 天数越少固定列越宽;
//   ② 长表头显式换行,断点固定;日期表头始终横排 nowrap;
//   ③ 正文字号 10.5px / 表头 9.5px(旧版为了 16~31 天压到 9.5/9px),A4 横向页边距 8mm/6mm。
test('schedPlanSheetHtml:2026-11-05 版式 — 日期先占 6%/天,固定列拿剩余宽度,字号加大', async () => {
  const mk = (no) => ({ 客户: 'A', 加工单号: 'GD-' + no, 工单行号: 1, 公司代码: '0', 日计划: { '2026-10-29': 1 } })
  const rows = [mk(1), mk(2), mk(3)]
  const h3d = await schedPlanSheetHtml(rows, [], { dates: ['2026-10-29', '2026-10-30', '2026-10-31'] })
  assert.ok(h3d.includes('<col style="width:6.00%"/>'), '3 天 ⇒ 每天 6%(≈65px,4 位数字 + 横排表头都放得下)')
  // 固定列按剩余宽度分:客户名称/单据编号 各取剩余宽度的 10.5/85.8(2026-11-13 加「订单数量」列
  //   10.49% → 9.84%;2026-11-18「未完成总数」改「工序未报工量」基准 5 → 5.6 ⇒ ≈9.36%)。
  //   ⚠ 这里只断档位(9%~11%)与两列同宽,不再钉死到两位小数 —— 每加/宽一列都会触发重算,
  //     钉死数字的断言只会变成"每次改版式都要改测试"的噪音。
  const fixedW3 = [...h3d.matchAll(/<col style="width:([\d.]+)%"\/>/g)].map((m) => Number(m[1]))
  // 这一组数据「客户等级」全空 ⇒ 该列已被 hideIfEmpty 隐藏,固定列第 0/1 位就是 客户名称/单据编号
  assert.ok(fixedW3[0] > 9 && fixedW3[0] < 11, '客户名称列 ≈9.8%(宽档,不是旧的 5%~7% 挤窄档)')
  assert.equal(fixedW3[0], fixedW3[1], '客户名称/单据编号 同一基准宽度,两列等宽')
  assert.ok(h3d.includes('padding:3px 3px;font-size:10.5px'), '正文 10.5px(≈7.9pt)、内边距 3px')
  assert.ok(h3d.includes('font-weight:600;text-align:center;font-size:9.5px'), '表头 9.5px')
  assert.ok(h3d.includes('@page{size:A4 landscape;margin:8mm 6mm}'), 'A4 横向,上下 8mm / 左右 6mm')
  assert.ok(h3d.includes('table{width:100%;border-collapse:collapse;table-layout:fixed;border:1.5px solid #222}'),
    '表外框加粗一档(出纸不显得单薄)')
  // 1 天 ⇒ 固定列拿到更多宽度(日期少,固定列更宽,这就是"不再那么窄"的来源)
  const h1d = await schedPlanSheetHtml(rows, [], { dates: ['2026-10-29'] })
  const w1 = [...h1d.matchAll(/<col style="width:([\d.]+)%"\/>/g)].map((m) => Number(m[1]))
  const w3 = [...h3d.matchAll(/<col style="width:([\d.]+)%"\/>/g)].map((m) => Number(m[1]))
  assert.ok(w1[0] > w3[0], '1 天时客户名称列比 3 天时更宽')
  assert.equal(w1.length, w3.length - 2, '固定列数不变(只差 2 个日期列)')
  // 各列百分比加起来就是 100%(浏览器按 colgroup 铺满纸宽)
  for (const ws of [w1, w3]) {
    assert.ok(Math.abs(ws.reduce((a, b) => a + b, 0) - 100) < 0.5, '列宽合计 ≈100%')
  }
})

// 2026-11-04 用户口径「日期不要竖排」:日期表头**始终横排 nowrap**(绝不折成竖条);
//   2026-11-05 起打印天数最多 10 列,超出的入参只印前 10 列(防脏数据把版式压回挤窄形态)。
test('schedPlanSheetHtml:日期表头始终横排;超过 10 列只印前 10 列', async () => {
  const mk = (no) => ({ 客户: 'A', 加工单号: 'GD-' + no, 工单行号: 1, 公司代码: '0', 日计划: { '2026-10-29': 1 } })
  const rows = [mk(1), mk(2), mk(3)]
  assert.equal(PLAN_SHEET_MAX_PRINT_DAYS, 10, '一张纸最多 10 个日期列')
  const d10 = planSheetWindow('2026-10-29', 10)
  const h = await schedPlanSheetHtml(rows, [], { dates: d10 })
  assert.ok(!h.includes('writing-mode'), '日期表头不再竖排')
  assert.equal((h.match(/<th class="dt"/g) || []).length, 10, '10 个日期表头(横排)')
  assert.ok(h.includes('th.dt{white-space:nowrap'), '日期表头禁止折行(不会变竖条)')
  assert.ok(h.includes('>10/29</th>'), '列多时日期按「10/29」紧凑横排写法')
  assert.ok(h.includes('title="2026-10-29"'), 'date 表头保留完整日期 tooltip')
  assert.ok(h.includes('font-size:8px'), '8 天以上表头降一档字号(9px/8px),但不再压到 6px')

  const d31 = planSheetWindow('2026-10-01', 31)
  const h31 = await schedPlanSheetHtml(rows, [], { dates: d31 })
  assert.equal((h31.match(/<th class="dt"/g) || []).length, 10, '31 天入参也只印前 10 列')
  // 每行日期格 10 个 + 数字列 8 个(工序未报工量/订单数量/生产计划/实际完成/紧迫度/7天/15天/大于15)都带 class="r"
  assert.equal((h31.match(/<td class="r">/g) || []).length, 3 * (10 + 8), '每行 10 个日期格 + 8 个数字列')
  assert.ok(!h31.includes('td.d{font-size:7px'), '不再需要「极窄格降字号」那套补丁')
})

test('pickPlanSheetRows:只留勾选行、保持页面顺序;没勾选=空(不悄悄退回整线全打)', () => {
  const rows = [
    { 行id: 11, 加工单号: 'GD-A' }, { 行id: 12, 加工单号: 'GD-B' }, { 行id: 13, 加工单号: 'GD-C' },
  ]
  assert.deepEqual(pickPlanSheetRows(rows, [13, 11]).map((r) => r.加工单号), ['GD-A', 'GD-C'],
    '只留勾选的 2 行,顺序仍按页面(不是按勾选先后)')
  assert.deepEqual(pickPlanSheetRows(rows, []), [], '没勾选 ⇒ 空数组(由调用方提示先勾选)')
  assert.deepEqual(pickPlanSheetRows(rows, ['12']).map((r) => r.加工单号), ['GD-B'], '字符串 id 也认')
  assert.deepEqual(pickPlanSheetRows(rows, [null, '']), [], '空 id 不算勾选')
  assert.deepEqual(pickPlanSheetRows([], [11]), [], '接口没行 ⇒ 空')
  assert.deepEqual(pickPlanSheetRows(rows, [99]), [], '勾选行已不在返回里 ⇒ 空(不打出别人)')
})

test('printSchedPlanSheet:空数据不出纸;有数据出**一张**(计划+单据编号+二维码同一行)', async () => {
  const before = captured.printed
  assert.equal(await printSchedPlanSheet([], []), false, '空数据返回 false,不打印')
  assert.equal(captured.printed, before, '空数据不应触发 window.print')
  const ok = await printSchedPlanSheet([{
    客户: 'A', 生产线: '1号机', 加工单号: 'GD-1', 工单行号: 1, 公司代码: '0',
    物料编码: 'S031-3', 产品名称: '滤芯', 规格型号: '28*12', 需求数量: 10, 排产数量: 10,
    计划完工日期: '2026-11-05', 日计划: { '2026-10-31': 1 },
  }], ['2026-10-31'], { today: '2026-10-31', shop: '成型' })
  assert.equal(ok, true)
  assert.equal(captured.printed, before + 1, '走页面内打印(window.print 一次)')
  assert.ok(captured.html.includes('成型车间排单计划'), '标题:排单计划')
  assert.ok(!captured.html.includes('成型生产任务单'), '不再另起一张任务单')
  assert.ok(/data:image\/png/.test(captured.html), '同一行行尾二维码')
  assert.ok(captured.html.includes('GD-1') && captured.html.includes('S031-3'), '同一行主要信息(单据编号/商品编码)')
})

// ══════════════════════════════════════════════════════════════════
// 纸面「生产领料单」(浏览器打印层;2026-11-05 抽出 pickSlipHtml 便于单测)
// 用户口径:「明细只有 3 行,却给了多行的数据,并且二维码过大」「大于 9 行还能打印吗」
// ══════════════════════════════════════════════════════════════════
const slipRows = (n) => Array.from({ length: n }, (_, i) => ({
  物料编码: 'M-' + (i + 1), 材料名称: '材料' + (i + 1), 规格: '100*200', 单位: '张', 请领数量: (i + 1) * 2, 实发数量: i + 1, 备注: '',
}))
const slipPayload = (n) => ({
  标题: '生产领料单', 工单号: 'GD-T-1', 工单行号: 1, 领料单号: 'LL-T-1', 领料部门: '成型1线',
  打印日期: '2026-11-05', 明细: slipRows(n),
})

test('pickSlipHtml:空行不印订单号(3 行明细就只出现 3 次单号)+ 二维码 24mm 不压表格', () => {
  const html = pickSlipHtml(slipPayload(3), 'data:image/png;base64,AA')
  assert.equal((html.match(/GD-T-1#1/g) || []).length, 3, '3 行数据 → 单号只印 3 次(空行不重复)')
  assert.ok(html.includes('<td></td><td></td><td></td><td></td><td></td>'), '空行整行留白(八列)')
  assert.ok(html.includes('材料3') && !html.includes('材料4'), '只有 3 行数据')
  assert.ok(html.includes('width:24mm'), '二维码缩到 24mm')
  assert.ok(!html.includes('left:6mm;top:5mm'), '二维码不再绝对定位压在表格上')
  assert.ok(html.includes('@page{size:210mm 148.5mm'), '中一刀 210×148.5 横打')
  assert.ok(!html.includes('第 1/1 页'), '单页不印页码')
})

// 2026-12-03 用户口径:「所有打印的领料单和退料单都要在订单号后面都要带有物料编码」
test('pickSlipHtml:物料编码紧跟订单号(默认八列,二维码之后就是两个编码列)', () => {
  const html = pickSlipHtml(slipPayload(2), '')
  const heads = ['订单号', '物料编码', '材料名称', '规格', '单位', '请领数量', '实发数量', '备注']
  assert.equal((html.match(/<th>/g) || []).length, 8, '八列列头')
  heads.forEach((h, i) => {
    const at = html.indexOf(`<th>${h}</th>`)
    assert.ok(at > 0, '有列头 ' + h)
    if (i > 0) assert.ok(at > html.indexOf(`<th>${heads[i - 1]}</th>`), h + ' 排在 ' + heads[i - 1] + ' 之后')
  })
  assert.ok(html.includes('<th>订单号</th><th>物料编码</th>'), '物料编码紧挨订单号(中间不插别的列)')
  assert.ok(html.includes('<td class="nw sm">M-1</td>') && html.includes('<td class="nw sm">M-2</td>'),
    '每行的物料编码都印出来')
  assert.ok(html.includes('width:15%'), '订单号/物料编码两列各 15%')
  assert.ok(html.includes('td.sm{font-size:7.6pt}'), '编码列降一档字号,长编码不被省略号截断')
})

test('pickSlipHtml:超过 10 行自动换页,一行都不丢(13 行 → 2 页)', () => {
  const html = pickSlipHtml(slipPayload(13), '')
  assert.equal((html.match(/<div class="card">/g) || []).length, 2, '13 行 → 2 张纸')
  assert.ok(html.includes('第 1/2 页') && html.includes('第 2/2 页'), '每页标页码')
  for (let i = 1; i <= 13; i++) assert.ok(html.includes('材料' + i), '第 ' + i + ' 行必须在纸上(旧版 13 行会被截掉)')
  assert.equal((html.match(/GD-T-1#1/g) || []).length, 13, '13 行数据 → 单号 13 次')
})

test('printWoQr:带明细的载荷走同一套版式(打印层收到的是新 HTML)', async () => {
  const before = captured.printed
  const ok = await printWoQr(slipPayload(3))
  assert.equal(ok, true)
  assert.equal(captured.printed, before + 1, '走页面内打印(window.print 一次)')
  assert.ok(captured.html.includes('width:24mm'), '新二维码尺寸')
  assert.equal((captured.html.match(/GD-T-1#1/g) || []).length, 3, '空行不印单号')
})

// ── 2026-11-15:成型折算后数量 / 排单计划「生产计划数量」都走**工序口径** ──────────────────
// 用户截图报障:GD-2026-11-0028(成型换算率 0.5、排产 50)
//   ·「成型生产任务单」的「成型折算后数量」印的是 50(成品口径)⇒ 应为 25;
//   ·「成型车间排单计划」的「生产计划数量」印的是 50 ⇒ 应为 25。
// 两处统一收口到 moldPlanQty / PLAN_SHEET 的 工序计划量。

test('moldPlanQty:排产 × 成型换算率(detail 的 成型计划量 ÷ 计划合计)', () => {
  const row = { 排产数量: 50, 当前工序: '装箱', 当前工序计划量: 50 }
  const detail = { 计划合计: 50, 工序步骤: [{ 工序: '成型', 计划量: 25 }, { 工序: '装箱', 计划量: 50 }] }
  assert.equal(moldPlanQty(row, detail), 25, '成型 0.5 ⇒ 50 折算成 25')
  // 3 倍率(切炭那种率 >1 的路线,成型仍是 1):成型计划量 = 排产
  assert.equal(moldPlanQty({ 排产数量: 80 }, { 计划合计: 80, 工序步骤: [{ 工序: '成型', 计划量: 80 }] }), 80)
  // 没有 detail:当前工序就是成型 ⇒ 用后端算好的 当前工序计划量
  assert.equal(moldPlanQty({ 排产数量: 50, 当前工序: '成型', 当前工序计划量: 25 }, null), 25)
  // 没有 detail 且当前工序不是成型 ⇒ 不折算,退回排产数量(与旧版一致)
  assert.equal(moldPlanQty({ 排产数量: 50, 当前工序: '装箱', 当前工序计划量: 50 }, null), 50)
  // detail 里没有成型这道(路线不含成型)⇒ 同样退回排产数量,不印 0
  assert.equal(moldPlanQty({ 排产数量: 50 }, { 计划合计: 50, 工序步骤: [{ 工序: '切炭', 计划量: 50 }] }), 50)
})

test('schedPlanSheetHtml:生产计划数量走当前工序口径(成型 0.5:排产 50 → 印 25)', async () => {
  const rows = [{
    客户等级: '', 客户: '内部', 加工单号: 'GD-2026-11-0028', 工单行号: 1, 公司代码: '0',
    物料编码: 'T410', 规格型号: '63*40*193', 生产线: '4号车间',
    未交量: 50, 需求数量: 50, 订单数量: 50,
    排产数量: 50,        // 成品口径
    工序计划量: 25,      // 工序口径(planSheet 接口合并进来的,与当前工序同一道)
    当前工序计划量: 25,   // 台账当前工序(成型,换算率 0.5)= 25
    当前工序完工量: 0,
    交期: '2026-11-15', 交期紧迫度: 7, '7天已排': 25, '15天已排': 25, '大于15天已排': 0,
    日计划: { '2026-11-15': 25 },
  }]
  const html = await schedPlanSheetHtml(rows, ['2026-11-15'], { today: '2026-11-15', shop: '成型' })
  // 按表头定位「生产计划数量」那一列,断言单元格是 25(工序计划量)而不是 50(排产数量)
  const heads = [...html.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ''))
  const trMatch = /<tbody>([\s\S]*?)<\/tbody>/.exec(html)
  const firstTr = trMatch ? (/<tr>([\s\S]*?)<\/tr>/.exec(trMatch[1]) || [])[1] || '' : ''
  const cells = [...firstTr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/\s+/g, ''))
  const iP = heads.findIndex((h) => h.includes('生产计划数量'))
  assert.ok(iP >= 0, '纸面应有「生产计划数量」列')
  assert.equal(cells[iP], '25', '生产计划数量 = 当前工序计划量 25(不是排产数量 50)')
})

// ── 2026-11-18 用户口径:「未完成总数」改名「工序未报工量」,值 = 当前工序计划量 − 当前工序报工数量 ──
//   用户截图(第一轮):订单 480 / 生产计划 480 / 实际完成 240 ⇒ 印 480 − 240 = 240;
//   第二轮更正:「图一的应该是当前工序计划量-当前工序的报工数量」——
//   GD-2026-11-0032 在 4号车间 的当前工序是「组装装箱」(换算率 1,计划 480),已报 280 ⇒ 印 200,
//   与追溯弹窗的「未完成合计 200」同数;此时 planSheet 合并的「工序计划量」= 成型 240(plang 当前工序漂移),
//   只能当老接口的兜底。
test('planSheetUnreportedQty:当前工序计划量 − 报工量;做够记 0;工序计划量只做兜底', () => {
  assert.equal(planSheetUnreportedQty({ 当前工序计划量: 480, 当前工序完工量: 280 }), 200, '480 − 280 = 200')
  assert.equal(planSheetUnreportedQty({ 当前工序计划量: 480, 当前工序完工量: 240 }), 240, '480 − 240 = 240')
  assert.equal(planSheetUnreportedQty({ 当前工序计划量: 25, 当前工序完工量: 0 }), 25, '还没报工 ⇒ 全缺')
  assert.equal(planSheetUnreportedQty({ 当前工序计划量: 25, 当前工序完工量: 25 }), 0, '做够了 ⇒ 0')
  assert.equal(planSheetUnreportedQty({ 当前工序计划量: 25, 当前工序完工量: 30 }), 0, '做超了 ⇒ 0(纸面不印负数)')
  // 报工量在老接口里可能叫 报工量 / 已报工 —— 逐级回退
  assert.equal(planSheetUnreportedQty({ 当前工序计划量: 10, 报工量: 4 }), 6)
  assert.equal(planSheetUnreportedQty({ 当前工序计划量: 10, 已报工: 3 }), 7)
  // 老接口没有 当前工序计划量 ⇒ 回退 planSheet 的 工序计划量(没有键才对,别拿它去盖当前工序)
  assert.equal(planSheetUnreportedQty({ 工序计划量: 480, 当前工序完工量: 240 }), 240, '兜底:工序计划量 − 报工')
  // 两个都在 ⇒ 当前工序优先(实测行:工序计划量 240(成型)/当前工序计划量 480(装箱)/已报 280)
  assert.equal(planSheetUnreportedQty({ 工序计划量: 240, 当前工序计划量: 480, 当前工序完工量: 280 }), 200,
    '当前工序计划量优先 ⇒ 480 − 280 = 200,不是 240 − 280 → 0')
  // 本线工序行同理:用行上的当前工序那一对(台账计划已按换算率折过)
  assert.equal(planSheetUnreportedQty({ 行来源: '本线工序', 本线排产数量: 480, 当前工序计划量: 480, 当前工序完工量: 280 }), 200)
  // 缺键/脏值不印 NaN/undefined
  assert.equal(planSheetUnreportedQty({}), 0)
  assert.equal(planSheetUnreportedQty(null), 0)
  assert.equal(planSheetUnreportedQty({ 当前工序计划量: 'x', 当前工序完工量: 'y' }), 0)
})

test('schedPlanSheetHtml:工序未报工量/生产计划数量都走当前工序口径(480/280/200)', async () => {
  const rows = [{
    客户: '宁波市碧纯科技有限公司', 加工单号: 'GD-2026-11-0032', 工单行号: 1, 公司代码: '0',
    物料编码: 'C-78-11', 规格型号: "35*10*121/品名:Z001/料号:T031", 生产线: '4号车间',
    订单数量: 480, 需求数量: 480, 排产数量: 480,
    当前工序: '组装装箱',
    工序计划量: 240,        // planSheet 合并值(按 plang 当前工序 = 成型 算出来的,跨了道)
    当前工序计划量: 480,     // 台账当前工序 = 组装装箱(换算率 1)= 480
    当前工序完工量: 280,
    交期: '2026-11-26', 交期紧迫度: 8, '7天已排': 89, '15天已排': 100, '大于15天已排': 0,
    日计划: { '2026-11-26': 200 },
  }]
  const html = await schedPlanSheetHtml(rows, ['2026-11-26'], { today: '2026-11-26', shop: '成型' })
  assert.ok(html.includes('>工序<br>未报工量</th>'), '列头改名:工序未报工量(断行:工序 / 未报工量)')
  assert.ok(!html.includes('未完成'), '旧列头「未完成总数」不再出现')
  const heads = [...html.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ''))
  const trBody = (/<tbody>([\s\S]*?)<\/tbody>/.exec(html) || [])[1] || ''
  const firstTr = (/<tr>([\s\S]*?)<\/tr>/.exec(trBody) || [])[1] || ''
  const cells = [...firstTr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/\s+/g, ''))
  const iU = heads.findIndex((h) => h === '工序未报工量')
  const iPlan = heads.findIndex((h) => h === '生产计划数量')
  const iDone = heads.findIndex((h) => h === '实际完成数量')
  const iOrder = heads.findIndex((h) => h === '订单数量')
  assert.ok(iOrder >= 0 && iOrder < iPlan && iPlan < iU && iU < iDone,
    '2026-11-19 列顺序:订单数量 → 生产计划数量 → 工序未报工量 → 实际完成数量')
  assert.ok(iU >= 0, '纸面应有「工序未报工量」列')
  assert.equal(cells[iU], '200', '工序未报工量 = 当前工序计划量 480 − 报工 280 = 200')
  assert.equal(cells[iPlan], '480', '生产计划数量 = 当前工序计划量 480(不是 成型 240)')
  assert.equal(cells[iDone], '280', '实际完成数量 = 当前工序完工量 280')
})

// 2026-11-16 用户口径「打印的这两个填写需要可以删除数据的」:
// 弹窗里把「需方联系人 / 联系方式」清空后,纸面需方框必须**留空** ——
// 以前弹窗把"两个都空"当成"没传 buyer"(null),出纸回落到公司默认那组,
// 用户清了半天、打出来还是孙郝聪/13718162430 = 看起来删不掉。
test('打印采购订单:需方联系人/联系方式清空后纸面留空(不回落公司默认那组,2026-11-16)', () => {
  printPuOrder(PU_DOC, PU_LINES, { buyer: { 联系人: '', 联系方式: '' } })
  const html = captured.html
  assert.ok(html.includes('联 系 人：<br/>联系方式：</div>'), '需方框的联系人/联系方式留空(手填)')
  assert.ok(!html.includes('孙郝聪') && !html.includes('13718162430'),
    '显式传空 = 用户删掉了,不得回落到 COMPANY.buyer')
})

// 2026-11-18 混料单纸面:同一套版式,只换文案(列头/部门标签/签名)
// 与打印代理 print-agent.ps1 的 $heads / $deptText / $signTexts 一一对应
// ══════════════════════════════════════════════════════════════════
const mixPayload = () => ({
  标题: '混料单', 领料单号: 'PL-1', 领料部门: 'Admin', 打印日期: '2026-11-18',
  表头: ['工单号', '物料名称', '规格', '单位', '计划用量', '实际用量', '备注'],
  部门标签: '生产线',
  签名: ['配料人:', '复核人:', '工艺员:', '班长:'],
  明细: [{ 材料名称: '雅可比CS', 规格: '', 单位: 'kg', 请领数量: 86.172, 实发数量: 86.172, 备注: '' }],
})

test('pickSlipHtml:混料单换列头/部门标签/四条签名(缺省仍是领料单那套)', () => {
  const html = pickSlipHtml(mixPayload(), '')
  assert.ok(html.includes('<th>工单号</th>') && html.includes('<th>计划用量</th>')
    && html.includes('<th>实际用量</th>'), '七列列头换成混料的')
  assert.ok(!html.includes('<th>请领数量</th>'), '不再出现领料单的列头')
  assert.ok(html.includes('生产线:') && !html.includes('领料部门:'), '抬头那一栏叫「生产线」')
  for (const s of ['配料人:', '复核人:', '工艺员:', '班长:']) assert.ok(html.includes(s), '签名里有 ' + s)
  assert.ok(!html.includes('仓管员:'), '不再出现领料单的签名')
  assert.ok(html.includes('86.172'), '实际用量照印')
  // 版式没变:仍是中一刀横打
  assert.ok(html.includes('@page{size:210mm 148.5mm'), '同一套纸张')
})

test('pickSlipHtml:类别符号未给时回落领料单默认(老调用方零影响)', () => {
  const html = pickSlipHtml(slipPayload(1), '')
  assert.ok(html.includes('<th>订单号</th>') && html.includes('<th>请领数量</th>'), '默认列头不变')
  assert.ok(html.includes('领料部门:'), '默认部门标签不变')
  assert.ok(html.includes('部门主管:') && html.includes('仓管员:'), '默认签名不变')
})

// ══════════════════════════════════════════════════════════════════
// 2026-11-18 第二轮:混料单改《成型配料记录》(YJ-QR-147)横板 A4
// 纸样 17 列,左右两坨纵向合并格 —— 浏览器兜底也必须是这张纸
// ══════════════════════════════════════════════════════════════════
const mixSheetPayload = (n = 2) => ({
  标题: '成型配料记录',
  领料单号: 'PL-1',
  纸面: {
    标题: '成型配料记录', 文件编码: 'YJ-QR-147', 序号: 1, 车间: '成型1线', 产品编号: 'A-45-01',
    配方版本号: '', 开始时间: '2026-11-18 09:01', 结束时间: '2026-11-18 09:20', 转速: '',
    配料批次号: 'PL-1', 物料水分: '', 配料人: 'admin', 确认人: '',
  },
  明细: Array.from({ length: n }, (_, i) => ({
    物料编号: 'M-00' + (i + 1), 物料名: '物料' + (i + 1), 添加比例: (50).toFixed(2) + '%',
    应投重量: '10', 实投重量: '9.8', 物料批次: 'B2026' + (i + 1),
  })),
})

test('mixSheetHtml:横板 A4 + 17 列 + 左右合并格(纸样版式)', () => {
  const html = mixSheetHtml(mixSheetPayload(2))
  // 2026-12-07:关键字 + 朝向写法,驱动才认得(A4 landscape),不再写死 297mm 210mm
  assert.ok(html.includes('@page{size:A4 landscape'), 'A4 横版')
  assert.ok(html.includes('成型配料记录') && html.includes('YJ-QR-147'), '标题 + 右上文件编码')
  for (const h of ['序号', '车间', '产品编号', '配方版本号', '物料编号', '物料名', '添加比例',
    '应投重量', '实投重量', '物料批次', '开始时间', '结束时间', '转速', '配料批次号',
    '物料水分', '配料人', '确认人']) {
    assert.ok(html.includes('>' + h + '<'), '列头缺:' + h)
  }
  // 左四列 + 右七列各只有一格(rowspan 合并),中间六列每行一个
  assert.equal((html.match(/rowspan="2"/g) || []).length, 11, '11 个合并格(左4 + 右7),rowspan = 实际 2 行')
  assert.ok(html.includes('M-001') && html.includes('B20261'), '物料行数据在')
  assert.ok(html.includes('admin') && html.includes('成型1线'), '抬头值在')
})

test('mixSheetHtml:有几个物料印几行,不补空行(用户报障「为什么打印出来有空行」)', () => {
  // 2026-12-07 用户截图:5 个物料的单,纸上却是 5 行数据 + 3 行空格
  const five = mixSheetHtml(mixSheetPayload(5))
  assert.equal((five.match(/<tr>/g) || []).length, 1 + 5, '表头 1 行 + 物料 5 行,不多画空行')
  assert.equal((five.match(/rowspan="/g) || []).length, 11, '合并格仍是 11 个')
  assert.ok(five.includes('rowspan="5"'), '合并格跨 5 行(跟着实际行数走)')
  // 极端情况:明细为空也要留 1 行,否则左/右那十一格无处显示
  const empty = mixSheetHtml({ ...mixSheetPayload(1), 明细: [] })
  assert.equal((empty.match(/<tr>/g) || []).length, 1 + 1, '空明细 ⇒ 表头 + 1 空行')
})

test('mixSheetHtml:只在词边界折行 + 合并格字号收一档(时间与批次号不许被劈断)', () => {
  const html = mixSheetHtml(mixSheetPayload(2))
  // 2026-12-07 实测:break-all 会把「2026-11-18 09:27」劈成「…13:」/「16」、
  // 「PL2611180001」劈成「PL261118000」/「1」⇒ 纸上抄号抄不全
  assert.ok(html.includes('word-break:normal'), '不许再用 break-all')
  assert.ok(html.includes('overflow-wrap:break-word'), '装不下时最后才断词')
  assert.ok(html.includes('td.mg{font-size:7.4pt}'), '合并格(批次号/时间)字号一档,一行放得下')
  assert.ok(html.includes('@page{size:A4 landscape'), '纸型仍是 A4 横向')
})

test('mixSheetHtml:明细超过 8 行自动续页,一行都不丢也不补白', () => {
  const html = mixSheetHtml(mixSheetPayload(11))
  assert.equal((html.match(/<div class="card">/g) || []).length, 2, '11 行 → 2 张纸')
  for (let i = 1; i <= 11; i++) assert.ok(html.includes('M-00' + (i < 10 ? i : i)), '第 ' + i + ' 行必须在纸上')
  assert.ok(html.includes('第 1/2 页') && html.includes('第 2/2 页'), '每页标页码')
  // 第一页满 8 行、第二页只有剩下 3 行(不补到 8)
  const cards = html.split('<div class="card">').slice(1)
  assert.equal((cards[0].match(/<tr>/g) || []).length, 1 + 8, '第 1 页 = 表头 + 8 行')
  assert.equal((cards[1].match(/<tr>/g) || []).length, 1 + 3, '第 2 页 = 表头 + 3 行')
})

test('mixSheetHtml:分锅记录和多次称量沿用原版纸面，只印一项添加比例', () => {
  const p = mixSheetPayload(1)
  p.纸面.配料批次号 = '2026121401'
  const original = mixSheetHtml(p)
  Object.assign(p.纸面, { 混料主单号: 'HL14', 混料记录号: 'PL001' })
  Object.assign(p.明细[0], {
    配方比例: '52.30%', 本锅应投比例: '50.00%', 实际投料比例: '49.10%',
    称量明细: [{ 重量: 5 }, { 重量: 4.8 }],
  })
  assert.equal(mixSheetHtml(p), original)
  assert.ok(original.includes('<th>添加比例</th>'))
  assert.ok(original.includes('<td>50.00%</td>'))
  assert.match(original, /2026121401/)
})
