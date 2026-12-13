/**
 * print-formats.js — 固定版式纸质单据打印(2026-09-23)
 * 现有版式:
 *   ① 银嘉采购订单(用户截图,PU_ORDER 打印):头部信息+物料行表+总计+注意事项+供/需方签章框;
 *      ⚠ 无金额版 = **送货单**:~~2026-11-24 起页头右上角带一个二维码~~ ——
 *      **2026-12-15 用户口径「现在打印无金额不需要带二维码了」⇒ 送货单(单张 + 合单)不再出二维码**;
 *   ② 退货单(用户截图,QC_RETURN 暂收退料单 打印):公司抬头+供应商/退货日期+行表+说明+签章行;
 *   ③ 二维码标签(2026-09-24,INV 勾选即打):75×100mm 七字段标签;
 *     ③b 仓位标识卡(2026-09-28 建为「库位标识卡」,2026-10-08 正名):同款 75×100mm,
 *        卡面=仓库/仓位地址/仓位编码,二维码=仓库编码@仓位编码(2026-10-18 去地址段);
 *   ④ 生产任务单(打印工单,2026-09-24):横向 A4 一表多行+行尾二维码=公司代码@工单号@1000+行号(2026-10-09 规则改版,woQrText)。
 * 打印通道:**页面内打印层 + window.print()**(`@core/panel/printChannel`,2026-10-20 全系统统一;
 *   旧「新窗口 HTML + 子窗口 print」已删除 —— 同源弹窗与主页面共用渲染进程,打印预览一卡就整页卡死);
 * 版面文字(公司抬头/注意事项/需方联系/生产任务单表头)为固定版式常量,改文案只动本文件。
 * 业务单据为纸面事实格式,不入 tt() 翻译层(ADR-0001)。
 * 纸面「总　计」的位数与明细一致(2026-10-03 用户口径,见 @core/panel/sumTotals):
 * 明细 decimal(18,4) 的 4 位不再被 2 位截断,也不出现 0.30000000000000004 这类浮点尾巴。
 */
import * as QRCodeMod from 'qrcode'
import { mixRatioText } from './mixRecordRows.js'
// ⚠ 这里写**相对路径**而不是 Vite 别名 `@core/panel/sumTotals`(2026-10-07):
//   本文件被 `node --test` 直接加载(print-formats.test.js / wo-qr.test.js),
//   而 node 不认 Vite 的 resolve.alias ⇒ 用别名会 ERR_MODULE_NOT_FOUND 把两条测试打挂。
//   测试可见的模块一律用相对路径;只走打包链路的模块才用别名。
//   另外 node ESM 必须写**扩展名**(Vite 可省),所以是 '../core/panel/sumTotals.js'。
import { sumKeepScale } from '../core/panel/sumTotals.js'
// 打印通道(2026-10-20):与面板单据打印同一条路 —— 主页面打印层 + window.print(),不弹窗。
// 与 sumTotals 同理写相对路径 + 扩展名:`node --test` 直接加载本文件时不认 Vite 别名。
import { printInPage } from '../core/panel/printChannel.js'
// 公司代码常量(2026-10-21 抽出到 core/panel/companyCode.js):三处二维码同源,别再写字面量 '0'。
import { COMPANY_CODE } from '../core/panel/companyCode.js'

/** qrcode 库兼容取用:CJS 互操作下 toDataURL 可能挂在 .default 上 */
function qrLib() {
  if (typeof QRCodeMod?.toDataURL === 'function') return QRCodeMod
  if (typeof QRCodeMod?.default?.toDataURL === 'function') return QRCodeMod.default
  return null
}

const COMPANY = {
  name: '惠州市银嘉环保科技有限公司',
  en: 'AGplus Technologies Co., Ltd',
  tel: '0752-5583930',
  fax: '0752-5583930',
  // 银嘉采购订单 抬头行
  brand: 'AGPLUS 银嘉',
  // 公司代码(2026-09-28 物料二维码口径):取旧系统 plang.comm,全库唯一值 '0'(常量已下沉到
  // core/panel/companyCode.js,材料仓条码二维码也用同一份);标识卡二维码前缀=公司代码@物料编码[@批号],
  // 与旧系统扫码解析口径一致
  companyCode: COMPANY_CODE,
  // 需方签章框
  buyer: { 单位名称: '惠州市银嘉环保科技有限公司', 联系人: '孙郝聪', 联系方式: '13718162430' },
  // 生产任务单(打印工单)固定表头文字:纸面页头只有标题
  //  (2026-10-21 用户口径:不印打印日期、不印制单人、线体也不印 ⇒ 原 woPreparedBy / woLineLabel 两常量已删)
  woTitle: '生产任务单',
  woColumns: ['序', '客户', '成品品名', '批号', '规格', '重点管控', 'PO单号', '排产数量', '每箱数量', '盘数', '交期', '备注', '二维码'],
  // 银嘉采购订单 注意事项(固定条款,转录自用户提供的纸面格式)
  notes: [
    '1.交货要求：供应商应在收到订单的24小时内回复是否可以按照要求日期交货，如未回复，视为同意我方交期要求，逾期对我方造成的损失，我方保留追究供应商责任的权利。',
    '2.品质要求：来料必须符合我方对产品的品质标准。',
    '3.包装要求：必须为外包装标识卡片且只有一个标识卡，同种物料标签需统一。',
    '4.标签要求：每批来料必须清楚地标签，标签单上面的物料名称、数量须与本订单合同保持一致，来料解送到我司仓库；对送货单未注明标识的产品，我司有权拒收或退回。',
    '5.验收标准：我方在收到货后的15天内检验并开出品质异议，包括订单数量、品质等。',
  ],
}

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmtDate = (v) => (v == null || v === '' ? '' : String(v).slice(0, 10).replace('T', ' '))
const fmtNum = (v) => {
  const n = Number(v)
  return v == null || v === '' || Number.isNaN(n) ? '' : String(n)
}

/** 出纸失败的统一提示(页面内打印不再依赖"允许弹出窗口",只可能被浏览器禁掉打印对话框) */
const PRINT_FAIL_MSG = '打印失败:浏览器阻止了打印,请允许本页面弹出打印对话框'

// ⚠ 2026-10-20:旧的子窗口打印函数(`openPrintWindow`)已**整段删除** ——
//   原因与替代见 `../core/panel/printChannel.js` 头部;本文件一律 printInPage(...),
//   **不要再往回加 window.open 打印**(单测里没有 window.open,写回去立刻 TypeError)。

/**
 * 生产任务单模板(2026-09-27 用户截图版式,生产工单列表/工单排产看板共用;2026-10-21 加「切炭」):
 *   成型生产任务单——横向 A4,列含 成型折算后数量;切炭 / 组装生产任务单——同列结构、无折算列(只差标题);
 *   行尾二维码 = 公司代码@工单号@(1000+工单行号)(woQrText,2026-10-09 规则改版;旧 工单号|批号|物料编码|排产数量|生产线 作废)。
 *   🔴 纸面页头只有标题(2026-10-21 用户口径:不印打印日期、不印制单人、线体也不印)。
 * @param title '成型生产任务单' | '切炭生产任务单' | '组装生产任务单'
 * @param rows  [{单据编号,公司代码?,工单行号?,是否重点管控产品,商品编码,商品名称,规格型号,订单数量,成型折算后数量,计划完工日期,批号,物料编码,排产数量,生产线}]
 */
/** 工单二维码内容(2026-10-09 规则改版):公司代码@工单号@(1000+工单行号),行号 3 位不足补 0。
 *  例:0@GD2608100001@1003 —— 尾段 = '1' + 3位行号补0 = 1000+行号;行号缺省按 1(MANU_ORDER 单行工单),
 *  公司代码缺省取 COMPANY.companyCode(plang.comm 全库唯一 '0')。扫码报工/领料按本口径解析。 */
export function woQrText(wo) {
  const no = String(wo?.['工单号'] ?? wo?.['单据编号'] ?? wo?.['合同号'] ?? wo?.['加工单号'] ?? '').trim()
  const xc = Number.parseInt(wo?.['工单行号'], 10)
  const comm = String(wo?.['公司代码'] ?? '').trim() || COMPANY.companyCode
  return `${comm}@${no}@${1000 + (Number.isFinite(xc) ? xc : 1)}`
}

/**
 * 成型生产任务单「成型折算后数量」= 该行**成型工序折算后的计划量**
 * (= 本行排产数量 × 成型换算率;与工序进度/看板/报工封顶同一算式)。
 *
 * <p>🔴 2026-11-15 修(用户截图:GD-2026-11-0028 成型 0.5,纸面却印 50):
 *   原来两个打印入口都直接印「排产数量」(成品口径)⇒ 成型换算率 ≠ 1 的单打出来是成品数,
 *   与实际要生产的成型件数不符。现统一走本函数:
 *   <ol>
 *     <li>有 `/px/processTask/detail` 的工序步骤(计划合计 = 行排产数量、成型.计划量 = 折算后量)
 *         ⇒ 排产数量 × (成型计划量 ÷ 计划合计);</li>
 *     <li>取不到 detail,但该行**当前工序就是成型** ⇒ 用「当前工序计划量」(后端已按台账/算式算好);</li>
 *     <li>都没有(切炭/装箱行,或老接口)⇒ 退回排产数量(不折算,行为与旧版一致)。</li>
 *   </ol>
 *
 * @param row    工单行(用 排产数量 / 当前工序 / 当前工序计划量)
 * @param detail `/px/processTask/detail` 的 data(可空)
 * @returns 成型工序口径的计划数量(4 位小数内)
 */
export function moldPlanQty(row, detail) {
  const plan = Number((row && row['排产数量']) || 0)
  const steps = (detail && detail['工序步骤']) || []
  const total = Number((detail && detail['计划合计']) || 0)
  const st = steps.find((x) => x && x['工序'] === '成型')
  const q = Number((st && st['计划量']) || 0)
  if (total > 0 && q > 0 && plan > 0) return Math.round(plan * (q / total) * 10000) / 10000
  if (row && row['当前工序'] === '成型' && Number(row['当前工序计划量'] || 0) > 0) {
    return Number(row['当前工序计划量'])
  }
  return plan
}

const TASK_SHEET_COLUMNS = {
  '成型生产任务单': ['单据编号', '是否重点管控产品', '商品编码', '商品名称', '规格型号', '订单数量', '成型折算后数量', '计划完工日期'],
  // 切炭(2026-10-21 用户口径「增加一种打印为切炭打印」):与组装同列结构,只差标题;
  //   要印「切炭工序量」是另一个口径(像成型那样按工艺路线折算),需要时再加列。
  '切炭生产任务单': ['单据编号', '是否重点管控产品', '商品编码', '商品名称', '规格型号', '订单数量', '计划完工日期'],
  '组装生产任务单': ['单据编号', '是否重点管控产品', '商品编码', '商品名称', '规格型号', '订单数量', '计划完工日期'],
}

export async function printWorkTaskSheet(title, rows) {
  const cols = TASK_SHEET_COLUMNS[title]
  if (!cols) return false
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && r['单据编号'])
  if (!list.length) return false
  // 纸面页头只有标题(2026-10-21 用户口径):不印打印日期、不印制单人、**线体也不印**——
  //   原来那行 `线体: xxx … 制单: 用户名 yyyy/M/d HH:mm:ss` 整行都没了。
  //   ⚠ 别加回来(单测 wo-qr.test.js 有守门断言);打印留痕另有去处:
  //     plang.打印人/打印时间 + asp_print(见 printStamp 接口),纸面不需要。
  const trs = []
  for (let i = 0; i < list.length; i++) {
    const r = list[i]
    let qr = ''
    try {
      const lib = qrLib()
      if (!lib) throw new Error('qrcode lib unavailable')
      qr = await lib.toDataURL(woQrText(r), { margin: 1, errorCorrectionLevel: 'M' })
    } catch (e) { console.warn('[print-formats] 工单二维码生成失败:', e?.message || e) }
    trs.push('<tr><td>' + (i + 1) + '</td>'
      + `<td class="no">${esc(r['单据编号'])}</td><td>${esc(r['是否重点管控产品'])}</td>`
      + `<td>${esc(r['商品编码'])}</td><td>${esc(r['商品名称'])}</td><td>${esc(r['规格型号'])}</td>`
      + `<td class="r">${esc(fmtNum(r['订单数量']))}</td>`
      + (title === '成型生产任务单' ? `<td class="r">${esc(fmtNum(r['成型折算后数量']))}</td>` : '')
      + `<td>${esc(r['计划完工日期'])}</td>`
      + `<td class="qr">${qr ? `<img src="${qr}"/>` : ''}</td></tr>`)
  }
  const ths = '<th>序号</th><th>单据编号</th><th>是否重点管控产品</th><th>商品编码</th><th>商品名称</th><th>规格型号</th><th>订单数量</th>'
    + (title === '成型生产任务单' ? '<th>成型折算后数量</th>' : '') + '<th>计划完工日期</th><th>二维码</th>'
  // 🔴 2026-11-05:列宽定死 + 单据编号不折行。
  //   用户反馈「扫出来的码和信息很难对应是哪一条」——纸面上「GD-2026-11-0018」被
  //   `word-break:break-all` + 等分列切成「GD-2026-11-001 / 8」,跟扫码列表里的
  //   单据编号对不上眼。固定列宽后 14% ≈ 39mm,11px 字号放得下完整单号。
  const colW = title === '成型生产任务单'
    ? ['4%', '14%', '8%', '9%', '17%', '11%', '7%', '8%', '9%', '13%']
    : ['4%', '15%', '9%', '10%', '19%', '12%', '8%', '9%', '14%']
  const colgroup = '<colgroup>' + colW.map((w) => `<col style="width:${w}">`).join('') + '</colgroup>'
  const body = '<style>'
    + '@page{size:A4 landscape;margin:8mm}'
    + 'body{font-family:"Microsoft YaHei",system-ui,sans-serif;margin:0;color:#111;font-size:12px}'
    + '.hd{text-align:center;margin-bottom:6px}'
    + '.hd .t{font-size:20px;font-weight:700;letter-spacing:6px}'
    + 'table{width:100%;border-collapse:collapse;table-layout:fixed}'
    + 'th,td{border:1.5px solid #000;padding:4px 5px;font-size:11px;word-break:break-all;vertical-align:middle}'
    + 'th{background:#f2f2f2;font-weight:600}'
    + 'td.no{white-space:nowrap;overflow:hidden}'
    + 'td.qr{text-align:center;padding:2px}td.qr img{width:64px;height:64px}'
    + '</style>'
    + '<div class="hd"><span class="t">' + esc(title) + '</span></div>'
    + '<table>' + colgroup + '<thead><tr>' + ths + '</tr></thead><tbody>' + trs.join('') + '</tbody></table>'
  // 🔴 2026-10-19:改走**页面内打印**(与面板单据打印同一条路),不再弹窗。
  //   现场实测:打印工单(哪怕只有 1 张)后整页僵死、刷新无效、只能关标签 —— 弹窗与主页面共用渲染进程,
  //   打印预览/虚拟打印机一卡就一起死。页面内打印走 window.print(),和"打单据"完全一致。
  if (!printInPage(title, body)) { alert(PRINT_FAIL_MSG); return false }
  return true
}

/**
 * ⚠ 2026-10-14 已删除 `printFeedingSheet`(生产投料单版式):它的物料明细行全部来自
 *   自建 BOM(/px/workOrderBom → bs_bom),随 MES 自建「物料清单(BOM)」功能整体下线,
 *   两个调用点(工单列表 / 工单排产看板)的「生产投料单」打印项同步移除。若将来有了新的
 *   投料数据源,按原截图版式重新实现即可(纵向 A4、每工单一页、物料表=定额×需求数量)。
 */

/**
 * 银嘉采购单据固定版式公共块(2026-09-28 采购入库单·无金额版与采购订单共用;改文案/版式只动这里):
 * CSS 与 品牌/注意事项/供/需签章框 两版式逐字相同——抽常量防复制粘贴,纸面事实文案不入 tt()(ADR-0001)。
 */
const PU_SHEET_CSS = '<style>'
  // ── 2026-12-09 打样加固(用户口径「所有打印要加强像素,每个打印机都可能不一样」)──────────
  // ① **补 @page 钉死纸型/方向**:这两张单此前是全系统**唯一没有 @page** 的版式(其余模板早就写了
  //    @page{size:…}),纸型与方向完全跟随打印机驱动的默认值 —— 供应商那台针式机的默认纸是横向
  //    联单,于是 A4 纵向版式被**整张转了 90°**打出来(现场照片见 _scratch/print-diag-*)。声明
  //    纸型后浏览器按 A4 纵向排版/预览,驱动再想转也有明确意图可依。
  // ② **线宽 1px→1.5px、颜色 #444→#000**:1px = 0.26mm,在 180~200dpi 的针式/热敏机上只有 1~2 个
  //    点,必然被打成断续虚线;1.5px ≈ 0.4mm ≈ 3 个点才连得住(与「材料码/生产任务单」既有的
  //    1.5px solid #222 口径一致)。
  // ③ **字号 11px→12px、字重 600→700**:11px 中文在 180dpi 上只剩二十来个点,笔画会粘连;
  //    备注/说明一起提到 12px,行高 1.55→1.6。
  // ④ **去掉 dotted 填写线**(`.info .v`):点线在低分辨率机上直接碎成散点,改 1px 实线黑。
  // ⑤ **表头/总计底色加 print-color-adjust:exact**:否则浏览器默认不印背景色,表头与数据行分不开。
  // ⚠ 纸型仍按 A4 纵向**声明意图**;针式联单机(241×140 连续纸)另有一套压缩档 —— 见下方
  //   {@link PU_SHEET_LIAN_DAN_CSS}(2026-12-11 补齐待办第 4 条,打印弹窗「纸型」选 241×140 联单时追加)。
  + '@page{size:A4 portrait;margin:10mm}'
  + '.brand{font-size:12px;color:#000;margin-bottom:2px}'
  + '.brand b{font-size:15px;color:#1e6fb8;margin-right:8px}'
  + 'h1{font-size:21px;text-align:center;margin:4px 0 12px;letter-spacing:4px;font-weight:700}'
  + '.info{display:grid;grid-template-columns:1fr 1fr;gap:8px 40px;margin:0 0 10px;font-size:12.5px}'
  + '.info .f{white-space:nowrap}.info .f b{font-weight:400}'
  + '.info .v{display:inline-block;min-width:180px;border-bottom:1px solid #000;padding:0 6px 1px}'
  + '.info .v.s{min-width:80px}'
  // 合单送货单抬头「订单编号」是多个单号串:整格换行,别被 inline-block 的最小宽撑出纸边
  + '.info .v.w{display:block;min-width:0;white-space:normal;word-break:break-all}'
  + 'table{width:100%;border-collapse:collapse;table-layout:fixed}'
  + 'th,td{border:1.5px solid #000;padding:5px;font-size:12px;word-break:break-all;vertical-align:middle}'
  + 'th{background:#f2f2f2;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
  + 'td.r{text-align:right}td.c{text-align:center}'
  + '.sum td{background:#fafafa;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
  + '.notes{margin:10px 0 8px;font-size:12px;line-height:1.6}'
  + '.notes .t{font-weight:700;font-size:13px;margin-bottom:2px}'
  // 页头行:信息区占满整宽(2026-12-15 送货单去二维码后,右上角不再有 26mm 的码位)
  + '.head{display:flex;gap:6mm;align-items:flex-start;margin:0 0 10px}'
  + '.head .info{flex:1;min-width:0;margin:0}'
  + '.sign{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:8px}'
  + '.sign .box{border:1.5px solid #000;min-height:110px;padding:6px 10px;font-size:12px;line-height:1.9}'
  + '.sign .box .t{text-align:center;font-weight:700;letter-spacing:8px;margin-bottom:4px}'
  // ── 2026-12-11 窄纸兜底(待办「适配所有打印机」的收口)────────────────────────────
  // 症状:纸比 A4 窄的机器(联单纸、可打印区被驱动吃掉几十毫米)上,**右边整块没有**、也不翻页。
  // 原因(实测):抬头两列 grid 的填写位写死 `.info .v{min-width:180px}` ⇒ 整张单的**最小版面宽
  //   582px ≈ 154mm**;纸宽 <174mm(154 + 左右各 10mm 边距)时抬头横向溢出,浏览器在纸边直接裁掉
  //   (打印不会把它折行,也不会加第 2 页)。逐档实测见 docs/development/送货单联单版式与窄纸兜底-20261211.md。
  // 修法:只在**窄纸**下(版面 < 700px ≈ 185mm)把填写位放开收缩,宽纸(A4 = 794px / 可打印 718px)一字不动。
  + '@media print and (max-width:700px){'
  + '.info{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px}'
  + '.info .f{white-space:normal}'
  + '.info .v,.info .v.s{display:inline;min-width:0;padding:0 2px}'
  + '}'
  + '</style>'
const PU_BRAND_HTML = `<div class="brand"><b>${esc(COMPANY.brand)}</b>${esc(COMPANY.en)}　${esc(COMPANY.name)}</div>`
const PU_NOTES_HTML = `<div class="notes"><div class="t">注意事项：</div>${COMPANY.notes.map((n) => `<div>${esc(n)}</div>`).join('')}</div>`
/**
 * 241×140 联单压缩档(2026-12-11,`打印加固与多打印机适配-20261209.md` §六 待办第 4 条)。
 *
 * <p>给**针式联单机**(241×140 连续纸,带跑孔)用:纸比 A4 **宽 31mm、矮 157mm**,所以不是"把 A4 缩小",
 * 而是**横过来重排** —— 增加横向可用宽(190mm→233mm,7 列表格每列更宽、不再挤成两行),
 * 同时把纵向所有间距压紧(标题 21→15px、信信息区 3 行单行化、签章框 110px→20mm、注意事项 12→9.5px),
 * 让「抬头 + 行表 + 注意事项(采购订单还有供/需签章框)」**一张联单出完**,不再续第 2 张。
 *
 * <p>怎么用:调用方 `printPuOrder / printPuOrderNoAmount / printPuDeliveryNoteMerged` 的 `opts.paper === 'ROLL241'`
 * 时,把它**追加在 {@link PU_SHEET_CSS} 之后**(同级 @page 后写者胜;纸张选项由打印弹窗的「纸型」下拉传入,
 * 见 `core/panel/printProfile.js`)。不选联单则一个字节都不进纸面 —— A4 / 自动两种纸型行为完全不变。
 *
 * <p>⚠ 字号没有再往下压:正文仍是 **12px**(与 2026-12-09 加固同档,11px 在 180dpi 针式机上必糊),
 * 省高度靠**间距与行数**而不是缩字;正文密度校验见同批测量(联单档送货单 1 页 / 采购订单 1 页)。
 */
const PU_SHEET_LIAN_DAN_CSS = '<style>'
  + '@page{size:241mm 140mm;margin:4mm}'
  + '.brand{font-size:11px;margin-bottom:0}'
  + '.brand b{font-size:13px;margin-right:6px}'
  + 'h1{font-size:16px;margin:1px 0 4px;letter-spacing:3px}'
  // 抬头 6 个字段挤成 3 行 × 2 列,填写位改成**内联下划线**(块级/最小宽会把行撑高、也会撑出纸边)。
  // ⚠ 不许用 `text-overflow:ellipsis` 截断:供应商名称/单号是业务事实,纸上少一个字比换行更糟。
  + '.info{font-size:11.5px;gap:2px 16px;margin:0 0 4px}'
  + '.info .f{white-space:normal;word-break:break-all}'
  + '.info .v,.info .v.s{display:inline;min-width:0;padding:0 3px;border-bottom:1px solid #000}'
  + '.info .v.w{display:block;min-width:0}'
  + '.head{gap:4mm;margin:0 0 4px}'
  + 'th,td{padding:3px 4px;font-size:12px}'
  // 列宽按内容走(等分会把「粉料规格及要求」这种长串挤成两行),换行只在词边界,实在放不下才断
  + 'table.lian{table-layout:auto}'
  + 'table.lian th,table.lian td{word-break:normal;overflow-wrap:break-word}'
  // 联单一页装不下时自然续第 2 张,但**一行不许被劈成两半**(针式机上等于那行数据丢失)
  + 'th,td,tr{break-inside:avoid;page-break-inside:avoid}'
  + 'thead{display:table-header-group}'
  + '.notes{margin:4px 0 0;font-size:10px;line-height:1.35}'
  + '.notes .t{font-size:11px;margin-bottom:1px}'
  + '.sign{gap:16px;margin-top:4px}'
  + '.sign .box{min-height:20mm;padding:3px 6px;font-size:10px;line-height:1.5}'
  + '.sign .box .t{letter-spacing:5px;margin-bottom:2px}'
  + '</style>'
/** 联单档是否生效(只有打印弹窗选「241×140 联单」才进纸面,其余纸型行为不变) */
const wantsLianDan = (opts) => !!opts && opts.paper === 'ROLL241'
/** 纸面 CSS 组合:公共块 + (联单档) —— 顺序不能反,同级 @page 后写者胜 */
const puSheetCss = (opts) => PU_SHEET_CSS + (wantsLianDan(opts) ? PU_SHEET_LIAN_DAN_CSS : '')
/**
 * 行表开标签:联单档多一个 `class="lian"`(宽纸不带,纸面 HTML 与加固前逐字一致)。
 * 为什么要这个类:联单纸 233mm 上 6~9 列若还按 `table-layout:fixed` **等分**,
 * 「粉料规格及要求」这种长串(`63.1*69*149/44.5*49*149`)会被挤成两行;
 * 联单档改用 `table-layout:auto`,让规格列按内容吃宽(实测一行放得下)。
 */
const puTableOpen = (opts) => (wantsLianDan(opts) ? '<table class="lian"' : '<table') + '><thead><tr>'
/**
 * 供方/需方签章框(2026-11-11 用户口径):
 *   · **供方「单位名称」带入供应商名称**(以前恒留空让供应商手写);
 *   · **需方「联系人 / 联系方式」改为打印前弹窗选**(下拉选名字与联系方式、可新增),
 *     由调用方经 `opts.buyer` 传进来;没传就沿用公司默认那组(`COMPANY.buyer`),老纸不变。
 * ⚠ 送货单(无金额版)**不印这个框**(用户口径「送货单下方不需要写供方和需方」)。
 */
function puSignHtml(supplierName, buyer) {
  const b = buyer || COMPANY.buyer
  return '<div class="sign">'
    + `<div class="box"><div class="t">供　方</div>单位名称：${esc(supplierName)}<br/>联 系 人：<br/>联系方式：</div>`
    + `<div class="box"><div class="t">需　方</div>单位名称：${esc(COMPANY.buyer['单位名称'])}<br/>联 系 人：${esc(b['联系人'])}<br/>联系方式：${esc(b['联系方式'])}</div>`
    + '</div>'
}

/**
 * 银嘉采购订单
 * @param doc  头数据(单据编号/单据日期/供应商编码/供应商/付款方式)
 * @param lines 行数据(物料编码/物料名称/规格型号/单价/单位/数量/金额/预计到货日期/备注/税率%)
 * @param {{onDone?:Function}} [opts] 打印层摘掉(afterprint)后回调一次 —— 打印弹窗用它刷新「已打印记录」,
 *        避免打印对话框还开着时重绘界面(2026-10-29 卡顿口径)
 * @return {boolean} true=已交给打印层(弹窗据此决定是否撤销刚落的打印记录)
 */
export function printPuOrder(doc, lines, opts) {
  const rows = (Array.isArray(lines) ? lines : []).filter((l) => l && (l['物料编码'] || l['物料名称']))
  const pad = Math.max(0, 4 - rows.length)
  const tax = rows.some((l) => Number(l['税率%']) > 0) ? '是' : '否'
  const totalQty = sumKeepScale(rows.map((l) => l['数量'])) ?? 0
  const totalAmt = sumKeepScale(rows.map((l) => l['金额'])) ?? 0
  const trs = rows.map((l) => '<tr>'
    + `<td>${esc(l['物料编码'])}</td><td>${esc(l['物料名称'])}</td><td>${esc(l['规格型号'])}</td>`
    + `<td class="r">${esc(fmtNum(l['单价']))}</td><td>${esc(l['单位'])}</td><td class="r">${esc(fmtNum(l['数量']))}</td>`
    + `<td class="r">${esc(fmtNum(l['金额']))}</td><td>${esc(fmtDate(l['预计到货日期']) || fmtDate(doc['交货日期']))}</td>`
    + `<td>${esc(l['备注'])}</td></tr>`).join('')
    + Array.from({ length: pad }, () => '<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>').join('')
  const body = puSheetCss(opts)
    + PU_BRAND_HTML
    + '<h1>银嘉采购订单</h1>'
    + '<div class="info">'
    + `<span class="f">订单编号：<span class="v">${esc(doc['单据编号'])}</span></span>`
    + `<span class="f">下单日期：<span class="v">${esc(fmtDate(doc['单据日期']))}</span></span>`
    + `<span class="f">供应商编号：<span class="v">${esc(doc['供应商编码'])}</span></span>`
    + `<span class="f">供应商名称：<span class="v">${esc(doc['供应商'])}</span></span>`
    + `<span class="f">付款方式：<span class="v s">${esc(doc['付款方式'])}</span></span>`
    + `<span class="f">是否含税：<span class="v s">${tax}</span></span>`
    + '</div>'
    + puTableOpen(opts)
    + ['物料编码', '物料名称', '粉料规格及要求', '单价', '单位', '数量', '小计', '交期要求', '备注']
        .map((h) => `<th>${esc(h)}</th>`).join('')
    + '</tr></thead><tbody>' + trs
    + `<tr class="sum"><td colspan="5" class="c">总　计</td>`
    + `<td class="r">${esc(fmtNum(totalQty))}</td><td class="r">${esc(fmtNum(totalAmt))}</td><td></td><td></td></tr>`
    + '</tbody></table>'
    + PU_NOTES_HTML
    // 签章框:供方单位名称 = 本单供应商;需方联系人/联系方式 = 打印前弹窗选的那一组(opts.buyer)
    + puSignHtml(doc['供应商'] || doc['供应商名称'], opts && opts.buyer)
  // 返回「是否真的交给打印层」:打印弹窗据此决定关窗,还是留在窗里让用户重试
  // (2026-11-07 采购订单打印弹窗)
  const ok = printInPage('银嘉采购订单-' + (doc['单据编号'] || doc['单号'] || doc['编号'] || ''), body, opts)
  if (!ok) alert(PRINT_FAIL_MSG)
  return ok
}

/**
 * 采购订单·无金额版 = **送货单**(2026-09-28 是"采购订单另一种版式",2026-11-11 用户改名):
 *   「打印无金额的采购订单报表名字改为送货单。送货单下方不需要写供方和需方。」
 *   ⇒ ① 纸面标题 `送货单`(打印层文档名也改);② **不印供方/需方签章框**;
 *   其余与采购订单同款:品牌行、信息区(付款方式/是否含税)、注意事项;行表无 单价/小计,
 *   总计行只留数量合计。
 *   **2026-12-15 用户口径「现在打印无金额不需要带二维码了」**:2026-11-24 加在页头右上角的那个
 *   二维码(全部行 `订单编号@物料编码@数量`)已去掉,单张与合单({@link printPuDeliveryNoteMerged})
 *   都不再出码;要恢复只把 `qr` 那段加回来(取数口径见 git 历史 / 该口径文档)。
 *   函数签名仍是 async(调用方一律 `await`,与 printProductionTask 同款),改动只删二维码。
 *   **2026-12-16 用户口径「供应商打印无金额送货单的时候不要交期要求那一行,有金额那一行保持不变」**:
 *   送货单行表**去掉「交期要求」列**(原来印 行.预计到货日期,缺省回落单头交货日期);
 *   有金额版({@link printPuOrder})保持不变。行表 = 物料编码/物料名称/粉料规格及要求/单位/数量/备注。
 * @param doc  头数据(同 printPuOrder)
 * @param lines 行数据(同 printPuOrder:物料编码/物料名称/规格型号/单价/单位/数量/金额/预计到货日期/备注)
 * @param {{onDone?:Function}} [opts] 打印层摘掉后回调一次(同 printPuOrder)
 * @return {Promise<boolean>} true=已交给打印层
 */
export async function printPuOrderNoAmount(doc, lines, opts) {
  const rows = (Array.isArray(lines) ? lines : []).filter((l) => l && (l['物料编码'] || l['物料名称']))
  const tax = rows.some((l) => Number(l['税率%']) > 0) ? '是' : '否'
  // 2026-12-07 用户口径「赠品单独占一行」:赠品不再占一列,而是同物料拆成独立一行
  // (数量 = 赠品数量,备注带「赠品」);没有赠品的老纸面一个字节不变。
  const printRows = []
  for (const l of rows) {
    printRows.push({ ...l, 数量: Number(l['数量']) || 0, 备注: l['备注'] || '' })
    const gift = Number(l['赠品数量']) || 0
    if (gift > 0) {
      printRows.push({ ...l, 数量: gift, __gift: true,
        备注: [l['备注'], '赠品'].filter(Boolean).join('；') })
    }
  }
  const pad = Math.max(0, 4 - printRows.length)
  const totalQty = sumKeepScale(printRows.map((l) => l['数量'])) ?? 0
  // 2026-12-16 用户口径「供应商打印无金额送货单的时候不要交期要求那一行,有金额那一行保持不变」:
  //   送货单(单张 + 合单)行表**不再印「交期要求」列**(原来取 行.预计到货日期,缺省回落单头交货日期);
  //   有金额版(printPuOrder)原样保留。列从 7 → 6,补空行/合计行同步减一格。
  const trs = printRows.map((l) => '<tr>'
    + `<td>${esc(l['物料编码'])}</td><td>${esc(l['物料名称'])}</td><td>${esc(l['规格型号'])}</td>`
    + `<td>${esc(l['单位'])}</td><td class="r">${esc(fmtNum(l['数量']))}</td>`
    + `<td>${esc(l['备注'])}</td></tr>`).join('')
    + Array.from({ length: pad }, () => '<tr>' + Array.from({ length: 6 },
        (_, i) => (i === 0 ? '<td>&nbsp;</td>' : '<td></td>')).join('') + '</tr>').join('')
  const body = puSheetCss(opts)
    + PU_BRAND_HTML
    + '<h1>送货单</h1>'
    + '<div class="head"><div class="info">'
    + `<span class="f">订单编号：<span class="v">${esc(doc['单据编号'])}</span></span>`
    + `<span class="f">下单日期：<span class="v">${esc(fmtDate(doc['单据日期']))}</span></span>`
    + `<span class="f">供应商编号：<span class="v">${esc(doc['供应商编码'])}</span></span>`
    + `<span class="f">供应商名称：<span class="v">${esc(doc['供应商'])}</span></span>`
    + `<span class="f">付款方式：<span class="v s">${esc(doc['付款方式'])}</span></span>`
    + `<span class="f">是否含税：<span class="v s">${tax}</span></span>`
    + '</div>'
    + '</div>'
    + puTableOpen(opts)
    + ['物料编码', '物料名称', '粉料规格及要求', '单位', '数量', '备注']
        .map((h) => `<th>${esc(h)}</th>`).join('')
    + '</tr></thead><tbody>' + trs
    + `<tr class="sum"><td colspan="4" class="c">总　计</td>`
    + `<td class="r">${esc(fmtNum(totalQty))}</td>`
    + '<td></td></tr>'
    + '</tbody></table>'
    + PU_NOTES_HTML
    // ⚠ 无供方/需方签章框(2026-11-11 用户口径「送货单下方不需要写供方和需方」)
  const ok = printInPage('送货单-' + (doc['单据编号'] || doc['单号'] || doc['编号'] || ''), body, opts)
  if (!ok) alert(PRINT_FAIL_MSG)
  return ok
}

/**
 * 采购订单·送货单·**合单版**(2026-12-07 用户口径「无金额打印(送货单)也需要有和合单生单一样的功能」)
 *
 * <p>与单张送货单同一套版面(CSS/品牌/注意事项),差别只有两处:
 * <ol>
 *   <li>抬头「订单编号」= 本次合单的**全部订单号**(`、` 连接),并注明张数;</li>
 *   <li>行表多一列 **订单编号** —— 合单后只靠单号才知道这行原来属于哪张订单。</li>
 * </ol>
 * 赠品数量列 = 有赠品才印(手填值随行传入;不计价、只进合计)。
 * **2026-12-15 与单张送货单同批去掉了二维码**(用户口径「打印无金额不需要带二维码了」)。
 * **2026-12-16 与单张送货单同批去掉「交期要求」列**(用户口径「供应商打印无金额送货单的时候
 * 不要交期要求那一行,有金额那一行保持不变」)⇒ 行表 8 列 = 订单编号/物料编码/物料名称/
 * 粉料规格及要求/单位/数量/备注。
 */
export async function printPuDeliveryNoteMerged(doc, lines, opts) {
  const rows = (Array.isArray(lines) ? lines : []).filter((l) => l && (l['物料编码'] || l['物料名称']))
  const tax = rows.some((l) => Number(l['税率%']) > 0) ? '是' : '否'
  // 2026-12-07 用户口径「赠品单独占一行」:赠品不再占一列,而是同物料拆成独立一行
  // (数量 = 赠品数量,备注带「赠品」);没有赠品的老纸面一个字节不变。
  const printRows = []
  for (const l of rows) {
    printRows.push({ ...l, 数量: Number(l['数量']) || 0, 备注: l['备注'] || '' })
    const gift = Number(l['赠品数量']) || 0
    if (gift > 0) {
      printRows.push({ ...l, 数量: gift, __gift: true,
        备注: [l['备注'], '赠品'].filter(Boolean).join('；') })
    }
  }
  const pad = Math.max(0, 4 - printRows.length)
  const totalQty = sumKeepScale(printRows.map((l) => l['数量'])) ?? 0
  const orderNos = [...new Set(printRows.map((l) => String(l['来源订单号'] || '').trim()).filter(Boolean))]
  const padRow = '<tr>' + Array.from({ length: 7 }, (_, i) => (i === 0 ? '<td>&nbsp;</td>' : '<td></td>')).join('') + '</tr>'
  // 2026-12-16 与单张送货单同批:合单纸面也不再印「交期要求」列(有金额版不动) ⇒ 8 → 7 列
  const trs = printRows.map((l) => '<tr>'
    + `<td class="no">${esc(l['来源订单号'])}</td>`
    + `<td>${esc(l['物料编码'])}</td><td>${esc(l['物料名称'])}</td><td>${esc(l['规格型号'])}</td>`
    + `<td>${esc(l['单位'])}</td><td class="r">${esc(fmtNum(l['数量']))}</td>`
    + `<td>${esc(l['备注'])}</td></tr>`).join('')
    + Array.from({ length: pad }, () => padRow).join('')
  const headNo = orderNos.length ? orderNos.join('、') : String(doc['单据编号'] || '')
  const body = puSheetCss(opts)
    + PU_BRAND_HTML
    + '<h1>送货单</h1>'
    + '<div class="head"><div class="info">'
    + `<span class="f">订单编号：<span class="v w">${esc(headNo)}</span></span>`
    + `<span class="f">合单张数：<span class="v s">${orderNos.length || 1}</span></span>`
    + `<span class="f">下单日期：<span class="v">${esc(fmtDate(doc['单据日期']))}</span></span>`
    + `<span class="f">供应商编号：<span class="v">${esc(doc['供应商编码'])}</span></span>`
    + `<span class="f">供应商名称：<span class="v">${esc(doc['供应商'])}</span></span>`
    + `<span class="f">是否含税：<span class="v s">${tax}</span></span>`
    + '</div>'
    + '</div>'
    + puTableOpen(opts)
    + ['订单编号', '物料编码', '物料名称', '粉料规格及要求', '单位', '数量', '备注']
        .map((h) => `<th>${esc(h)}</th>`).join('')
    + '</tr></thead><tbody>' + trs
    + `<tr class="sum"><td colspan="5" class="c">总　计</td>`
    + `<td class="r">${esc(fmtNum(totalQty))}</td>`
    + '<td></td></tr>'
    + '</tbody></table>'
    + PU_NOTES_HTML
  const ok = printInPage('送货单-合单-' + (headNo || ''), body, opts)
  if (!ok) alert(PRINT_FAIL_MSG)
  return ok
}

/**
 * 退货单(暂收退料单)
 * @param doc  头数据(单据编号/单据日期/供应商)
 * @param lines 行数据(物料编码/物料名称/型号/数量/计量单位/不良原因/备注)
 */
export function printQcReturn(doc, lines) {
  const rows = (Array.isArray(lines) ? lines : []).filter((l) => l && (l['物料编码'] || l['物料名称']))
  const pad = Math.max(0, 4 - rows.length)
  const trs = rows.map((l) => '<tr>'
    + `<td>${esc(l['物料编码'])}</td><td>${esc(l['物料名称'])}</td><td>${esc(l['型号'])}</td>`
    + `<td class="r">${esc(fmtNum(l['数量']))}</td><td class="c">${esc(l['计量单位'])}</td>`
    + `<td>${esc(l['不良原因'])}</td><td>${esc(l['备注'])}</td></tr>`).join('')
    + Array.from({ length: pad }, () => '<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>').join('')
  const body = '<style>'
    // 与采购订单/送货单同批打样加固(2026-12-09):补 @page 钉死纸型方向、线 1px→1.5px 且转纯黑、
    // 字号 11px→12px;同样是无 @page 的两张纸面之一,不声明纸型就跟随驱动默认方向。
    + '@page{size:A4 portrait;margin:10mm}'
    + '.hd{text-align:center}'
    + '.hd .cn{font-size:22px;font-weight:700;letter-spacing:2px}'
    + '.hd .en{font-size:13px;margin:2px 0}'
    + '.hd .tel{font-size:12px;margin-bottom:8px}'
    + 'h1{font-size:20px;text-align:center;margin:4px 0 12px;letter-spacing:16px;font-weight:700}'
    + '.top{display:flex;align-items:flex-end;gap:24px;margin-bottom:8px;font-size:12.5px}'
    + '.top .f{white-space:nowrap}.top .f b{font-weight:400}'
    + '.top .v{display:inline-block;border-bottom:1px solid #000;padding:0 30px 1px 4px}'
    + '.top .grow{flex:1}'
    + 'table{width:100%;border-collapse:collapse;table-layout:fixed}'
    + 'th,td{border:1.5px solid #000;padding:5px;font-size:12px;word-break:break-all;vertical-align:middle}'
    + 'th{background:#f2f2f2;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + 'td.r{text-align:right}td.c{text-align:center}'
    + '.memo{border:1.5px solid #000;border-top:none;padding:6px 8px;font-size:12px}'
    + '.sign{display:flex;border:1.5px solid #000;border-top:none;padding:8px;font-size:12px}'
    + '.sign span{flex:1}'
    + '</style>'
    + '<div class="hd"><div class="cn">' + esc(COMPANY.name) + '</div>'
    + `<div class="en">${esc(COMPANY.en)}</div>`
    + `<div class="tel">电话：${esc(COMPANY.tel)} ／ 传真：${esc(COMPANY.fax)}</div></div>`
    + '<h1>退货单</h1>'
    + '<div class="top">'
    + `<span class="f">供应商：<span class="v">${esc(doc['供应商'])}</span></span>`
    + '<span class="grow"></span>'
    + `<span class="f">退货日期：<span class="v">${esc(fmtDate(doc['单据日期']))}</span></span>`
    + '</div>'
    + '<table><thead><tr>'
    + ['产品编码', '物料名称', '规格', '数量', '单位', '退货原因', '备　注'].map((h) => `<th>${esc(h)}</th>`).join('')
    + '</tr></thead><tbody>' + trs + '</tbody></table>'
    + '<div class="memo">说明：货物数量及规格请当面点清验收。</div>'
    + '<div class="sign"><span>总经理：</span><span>财务：</span><span>采购：</span><span>仓管：</span><span>供应商：</span></div>'
  if (!printInPage('退货单-' + (doc['单据编号'] || doc['单号'] || doc['编号'] || ''), body)) alert(PRINT_FAIL_MSG)
}

/**
 * 二维码标签·新版式(2026-09-24 用户拍板,替代 80×80 旧版式):商品界面「二维码标签」勾选即打。
 * 75×100mm 标签纸,一品一卡,一卡一页;字段=订单编号/供应商名称/物料编码/物料规格/数量/批次/生产日期
 * ——编码·规格取商品行,其余留横线手填;二维码=公司代码@物料编码[@批号](2026-09-28 口径,见下),
 * **整张单竖向排列**(2026-12-10 用户口径「就先将整个单向下排列,而不是现在这样的情况」):
 * 七行字段在上、二维码在它们正下方且**水平居中**(不再是右下角 absolute;20mm 码 + 7mm 间距)。
 * 旧服务端版式 /report/qr-label(inv-qr-label.jrxml)暂留可回滚。
 * 2026-09-28 采购入库单「打印标识卡」复用本版式:同一卡面,但行对象可多带可选键
 * (订单编号/供应商名称/数量/批次/生产日期)——单据上有事实值即打印填充,缺键行为与商品档案完全一致(留空手填)。
 * 2026-09-28 二次修正(用户实打反馈):供应商名称过长时 nowrap 溢出卡边 → 改 flex 版式——
 * 标签恒不折行(.lb),值区占剩余宽度、过长自动转行(.v word-break:break-all),空值仍留 22mm 手填横线。
 * 2026-09-28 三修(用户拍板):二维码内容改旧系统扫码口径——
 * 带批号=公司代码@物料编码@批号(如 0@XH-SX80250SX@20060908,采购入库单行);
 * 不带批号=公司代码@物料编码(如 0@XH-SX80250SX,商品档案行/无批次行)。规格·数量不再进码。
 * 公司代码取旧系统 plang.comm(全库唯一 '0'),常量见 COMPANY.companyCode。
 * 2026-11-24 用户口径「标识卡的二维码要带每箱数量」⇒ 有每箱数量时补**第 4 段**:
 *   公司代码@物料编码@批号@每箱数量(如 0@YJ-KBL-028@20261021@200)。
 *   ⚠ 第 4 段必须在**第 3 段(批号)非空**时才加 —— 三段码的第 3 段会被扫码端当成批号,
 *     批号空着补段会变成「0@编码@200」把每箱数量误读成批号(材料码打印的批次号本来就必填,
 *     MaterialLabelDialog 会拦空);不带每箱数量的老入口(商品档案/采购入库单)仍是 2/3 段码,不变。
 * @param rows [{编码, 规格, 数量?, 批次?, 每箱数量?, 订单编号?, 供应商名称?, 生产日期?}]
 */
/** 标识卡二维码内容:公司代码@物料编码[@批号[@每箱数量]](批号空→两段;2026-09-28 旧系统扫码口径) */
export function productCardQrText(card, companyCode = COMPANY.companyCode) {
  const code = card['编码']
  const batch = card['批次'] || ''
  const box = Number(card['每箱数量'])
  const segs = [companyCode, code, batch]
  // 每箱数量(2026-11-24):只在批号段就位时才补,避免「第 4 段」挤成「第 3 段」被误读成批号
  if (batch && Number.isFinite(box) && box > 0) segs.push(fmtNum(box))
  return segs.filter((s) => s !== '' && s != null).join('@')
}

export async function printProductCards(rows, opts) {
  const cards = (Array.isArray(rows) ? rows : []).filter((r) => r && r['编码'])
  if (!cards.length) return false
  const pageCss = '@page{size:75mm 100mm;margin:0}'
  // 🔴🔴 2026-12-08 用户报障:「采购订单打印标识卡,偶数页会出现空页」(「预览的时候就看到了」)
  //
  //   根因是**亚像素分页边界**,不是打印机、也不是驱动纸型(采购订单标识卡只走浏览器打印,
  //   全程不经过打印代理)。实测几何(ego + CDP,75×100mm 纸):
  //     页高 = 377.953px,而 `.card{height:100mm}` 量出来 = **377.95px** —— 卡比页**少 0.003px**。
  //   于是每张卡的底边都死死贴着页边界、只差几百分之一像素。浏览器真打分页时按设备像素取整
  //   (或纸的实际尺寸与名义值略有差异),这点余量就会**翻转**:一张卡被判成"跨页",
  //   多出来的那一页只有几个像素高 ⇒ **看着就是一整页空白**,而且必然隔一页出现一次
  //   ⇒ 与「偶数页空页」完全吻合。用理想纸高 printToPDF 复现不出来,现场真实纸张就翻转。
  //
  //   ⇒ 修法(不动版式、不改卡面尺寸):把卡高从 100mm **收到 99.6mm**,人为留出 0.4mm
  //     (≈1.5px)的安全余量,让卡底**永远不可能**压到页边界;同时加 `break-inside:avoid`
  //     不许被劈开。0.4mm 在 100mm 的卡上肉眼不可见,但足以吃掉取整误差。
  //     ⚠ 卡面**内容**仍按原比例排(内边距/字号/二维码尺寸一个都没改),只是卡框矮了 0.4mm。
  // 2026-12-10 第三轮用户口径:「字也要往下调整……现在只有横板能打出完整的二维码、能让物料编码正确显示就可以了」。
  //
  // 现场实测(横版打印):页面顶部约 **25mm** 落在纸外(75×100 的纸、对话框布局给的是横向),
  //   卡片内容整体被上移 —— 订单编号/供应商名称整行丢失、物料编码只剩下半截,二维码掉到纸中间。
  //   ⇒ 卡面**整块下移 27mm**(25mm + 2mm 余量)后,字段落在 27~67mm、二维码 71~91mm,
  //     正好落进「横版可见带 25~100mm」里 ⇒ 横版一次打全。
  //   ⚠ 竖版打印时顶部会多出 27mm 空白(内容仍在纸内、一样完整);要"顶格"就把本常量改回 5。
  const CARD_TOP_MM = 27
  const cardCss = '.card{width:75mm;height:99.6mm;max-height:99.6mm;box-sizing:border-box;border:0.35mm solid #000;'
    + `padding:${CARD_TOP_MM}mm 5mm 5mm 5mm;overflow:hidden;`
    // 竖列:字段行在上、二维码在最后一行右下方(靠右,不再居中)
    + 'display:flex;flex-direction:column;'
    + 'break-inside:avoid;page-break-inside:avoid;'
    + 'background:#fff;font-family:"Microsoft YaHei",system-ui,sans-serif;color:#111}'
    // 分页只加在"后面还有卡"的那张上;最后一张不分页(否则末尾必多一张白纸)
    + '.card:not(:last-child){page-break-after:always;break-after:page}'
    // 行距收紧(2026-12-10 第三轮):7 行 + 20mm 码要塞进「下移后的 67mm 可用高」
    + '.card .f{display:flex;align-items:flex-end;width:100%;margin:0.8mm 0;line-height:1.15;font-size:10pt}'
    + '.card .f .lb{flex:none;white-space:nowrap}'
    + '.card .f .v{flex:1 1 auto;min-width:22mm;border-bottom:0.25mm solid #000;padding:0 1mm 0.4mm;font-size:9.5pt;word-break:break-all;overflow-wrap:anywhere}'
    // 二维码:最后一行下方 4mm、靠右内缩 8mm(用户口径「而不是把这个二维码放在正中间」)
    + '.card .qr{align-self:flex-end;margin:4mm 8mm 0 0;width:20mm;height:20mm;flex:none}'
    + '.card .qr img{width:20mm;height:20mm;display:block}'
    + 'body{margin:0;background:#fff}'
  const trs = []
  for (const c of cards) {
    const qrText = productCardQrText(c)
    let qr = ''
    try {
      const lib = qrLib()
      if (!lib) throw new Error('qrcode lib unavailable')
      qr = await lib.toDataURL(qrText, { margin: 1, errorCorrectionLevel: 'M' })
    } catch (e) { console.warn('[print-formats] 二维码生成失败:', e?.message || e) }
    const f = (label, value) => `<div class="f"><span class="lb">${label}：</span><span class="v">${esc(value || '')}</span></div>`
    trs.push('<div class="card">'
      + f('订单编号', c['订单编号']) + f('供应商名称', c['供应商名称'])
      + f('物料编码', c['编码']) + f('物料规格', c['规格'])
      + f('数　　量', c['数量']) + f('批　　次', c['批次']) + f('生产日期', c['生产日期'])
      + `<div class="qr">${qr ? `<img src="${qr}"/>` : ''}</div>`
      + '</div>')
  }
  const body = '<style>' + pageCss + cardCss + '</style>' + trs.join('')
  // opts.onDone:打印结束(afterprint)后才回调 —— 调用方用它把「刷新数据」推迟到打印层摘掉之后,
  // 避免打印对话框打开期间还去重绘界面(2026-10-29 供应商现场「打印卡死」)
  if (!printInPage('产品标识卡', body, opts)) { alert(PRINT_FAIL_MSG); return false }
  return true
}

/**
 * 仓位标识卡(WHLOC 仓位档案「二维码标签」勾选即打,2026-09-28;2026-10-08 库位→仓位术语统一)
 * ——与商品标识卡同款 75×100mm 版式,
 * 卡面只放仓位字段(仓库/仓位地址/仓位编码),不含商品标识卡的 订单编号/供应商/数量/批次/生产日期 等字段
 * (用户口径:仓位卡只服务定位)。二维码=仓库编码@仓位编码(2026-10-18 用户口径:仓位地址含中文且会漂,
 * 不再进码;卡面仍显示地址)。空段保留占位,扫码端按 @ 切分后取首段=仓库编码、末段=仓位编码;
 * 兼容 2026-09-28 起已打印的旧三段码 仓库编码@仓位地址@仓位编码(取首段与末段即可)。
 * 卡面 CSS 与 printProductCards 同构:标签恒不折行(.lb),值区过长自动转行,二维码右下角 20×20mm。
 * @param rows [{仓库, 仓库编码, 仓位地址, 仓位编码}](仓位编码=行身份,缺码行跳过)
 */
/** 仓位标识卡二维码内容:仓库编码@仓位编码(两段固定顺序,空段保留占位) */
export function locationCardQrText(loc) {
  return [loc?.['仓库编码'], loc?.['仓位编码']].map((s) => String(s ?? '').trim()).join('@')
}

export async function printLocationCards(rows) {
  const cards = (Array.isArray(rows) ? rows : []).filter((r) => r && r['仓位编码'])
  if (!cards.length) return false
  const pageCss = '@page{size:75mm 100mm;margin:0}'
  const cardCss = '.card{width:75mm;height:100mm;box-sizing:border-box;border:0.35mm solid #000;'
    + 'padding:5mm 5mm 26mm 5mm;position:relative;page-break-after:always;background:#fff;font-family:"Microsoft YaHei",system-ui,sans-serif;color:#111}'
    + '.card:last-child{page-break-after:auto}'
    + '.card .f{display:flex;align-items:flex-end;margin:2.2mm 0;line-height:1.3;font-size:10.5pt}'
    + '.card .f .lb{flex:none;white-space:nowrap}'
    + '.card .f .v{flex:0 1 auto;min-width:22mm;border-bottom:0.25mm solid #000;padding:0 1mm 0.4mm;font-size:10pt;word-break:break-all;overflow-wrap:anywhere}'
    + '.card .qr{position:absolute;right:6mm;bottom:6mm;width:20mm;height:20mm}'
    + '.card .qr img{width:20mm;height:20mm;display:block}'
    + 'body{margin:0;background:#fff}'
  const trs = []
  for (const c of cards) {
    const qrText = locationCardQrText(c)
    let qr = ''
    try {
      const lib = qrLib()
      if (!lib) throw new Error('qrcode lib unavailable')
      qr = await lib.toDataURL(qrText, { margin: 1, errorCorrectionLevel: 'M' })
    } catch (e) { console.warn('[print-formats] 仓位二维码生成失败:', e?.message || e) }
    const f = (label, value) => `<div class="f"><span class="lb">${label}：</span><span class="v">${esc(value || '')}</span></div>`
    trs.push('<div class="card">'
      + f('仓　　库', c['仓库']) + f('仓位地址', c['仓位地址']) + f('仓位编码', c['仓位编码'])
      + `<div class="qr">${qr ? `<img src="${qr}"/>` : ''}</div>`
      + '</div>')
  }
  const body = '<style>' + pageCss + cardCss + '</style>' + trs.join('')
  if (!printInPage('仓位标识卡', body)) { alert(PRINT_FAIL_MSG); return false }
  return true
}

/**
 * 生产任务单(打印工单) — 横向 A4,一行=一张工单,行尾二维码;工单排产看板与生产工单面板共用本实现。
 * 二维码内容=公司代码@工单号@(1000+工单行号)(woQrText,2026-10-09 规则改版;扫码报工/领料入口口径)。
 * @param rows [{加工单号,公司代码?,工单行号?,客户,产品名称,批号,规格型号,重点管控,客户PO,排产数量,每箱数量,箱数,计划完工日期,备注,生产线}]
 * 纸面页头只有标题(2026-10-21 用户口径:不印打印日期/制单人/线体);原 opts(line/preparedBy)参数已删。
 * @return Promise<boolean> true=已交给浏览器打印(页面内打印层,不弹窗)
 */
export async function printProductionTask(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && r['加工单号'])
  if (!list.length) return false
  // 纸面页头只有标题(同 printWorkTaskSheet 的 2026-10-21 用户口径):不印打印日期/制单人/线体。
  //   打印留痕仍在后端:plang.打印人/打印时间 + asp_print(调用方打印后打 /px/scheduleBoard/printStamp)。
  const trs = []
  for (let i = 0; i < list.length; i++) {
    const r = list[i]
    let qr = ''
    try {
      const lib = qrLib()
      if (!lib) throw new Error('qrcode lib unavailable')
      qr = await lib.toDataURL(woQrText(r), { margin: 1, errorCorrectionLevel: 'M' })
    } catch (e) { console.warn('[print-formats] 工单二维码生成失败:', e?.message || e) }
    trs.push('<tr>'
      + `<td>${i + 1}</td>`
      + `<td>${esc(r['客户'])}</td><td>${esc(r['产品名称'])}</td><td>${esc(r['批号'])}</td>`
      + `<td>${esc(r['规格型号'])}</td><td>${esc(r['重点管控'])}</td><td>${esc(r['客户PO'])}</td>`
      + `<td>${esc(fmtNum(r['排产数量']))}</td><td>${esc(fmtNum(r['每箱数量']))}</td><td>${esc(fmtNum(r['箱数']))}</td>`
      + `<td>${esc(r['计划完工日期'])}</td><td>${esc(r['备注'])}</td>`
      + `<td class="qr">${qr ? `<img src="${qr}"/>` : ''}</td></tr>`)
  }
  const body = '<style>'
    + '@page{size:A4 landscape;margin:8mm}'
    + 'body{font-family:system-ui,"Microsoft YaHei",sans-serif;margin:0;color:#111}'
    + '.hd{text-align:center;margin-bottom:6px}'
    + '.hd .t{font-size:20px;font-weight:700;letter-spacing:6px}'
    + 'table{width:100%;border-collapse:collapse;table-layout:fixed}'
    + 'th,td{border:1.5px solid #000;padding:4px 5px;font-size:11px;word-break:break-all;vertical-align:middle}'
    + 'th{background:#f2f2f2;font-weight:600}'
    + 'td.qr{text-align:center;padding:2px}td.qr img{width:64px;height:64px}'
    + '</style>'
    + '<div class="hd"><span class="t">' + esc(COMPANY.woTitle) + '</span></div>'
    + '<table><thead><tr>'
    + COMPANY.woColumns.map((h) => `<th>${esc(h)}</th>`).join('')
    + '</tr></thead><tbody>' + trs.join('') + '</tbody></table>'
  if (!printInPage(COMPANY.woTitle, body)) { alert(PRINT_FAIL_MSG); return false }
  return true
}

/**
 * 工单二维码单张标签(2026-10-30,「手机扫码 · 生产领料」用)。
 *
 * 用户口径:「打印就先只是先打印工单二维码,在生成生产领料单的时候自动打印一次」。
 * ⇒ 只出一张 75×100mm 标签,卡面 = 标题 / 工单号 #行号 / 产品 / 规格,右下角二维码。
 * 二维码内容走 {@link woQrText} 的同一口径(公司代码@工单号@1000+行号)——
 * 现场用同一个扫码入口继续扫(生产领料、工序报工都认这个码)。
 *
 * @param {{工单号?:string, 工单行号?:number, 产品名称?:string, 规格型号?:string,
 *          标题?:string, 二维码内容?:string}} payload
 *        也接受后端 `/mobilePick/generate` 直接回的那份 `打印` 对象(字段名一致)。
 * @param {{onDone?:Function}} [opts]
 * @return {Promise<boolean>} true = 已交给页面内打印层(不弹新窗口)
 */
export async function printWoQr(payload, opts = {}) {
  const p = payload || {}
  const woNo = String(p['工单号'] ?? '').trim()
  if (!woNo) return false
  const qrText = String(p['二维码内容'] ?? '').trim() || woQrText(p)
  let qr = ''
  try {
    const lib = qrLib()
    if (!lib) throw new Error('qrcode lib unavailable')
    qr = await lib.toDataURL(qrText, { margin: 1, errorCorrectionLevel: 'M' })
  } catch (e) { console.warn('[print-formats] 工单二维码生成失败:', e?.message || e) }

  const title = String(p['标题'] ?? '').trim() || '领料单'
  const body = pickSlipHtml(p, qr)

  // 与其它标签同一条打印通道(页面内打印层 + window.print);opts.onDone 在 afterprint 后回调
  if (!printInPage(title, body, opts)) { alert(PRINT_FAIL_MSG); return false }
  return true
}

/**
 * 纸面「生产领料单」的 HTML(纯函数,2026-11-05 从 {@link printWoQr} 抽出来便于单测)。
 *
 * <p>这一版是**浏览器打印层**用的(手机/电脑上没接打印代理时的兜底)。2026-11-05 用户
 * 截图报「预览没变化」——他当时走的是浏览器打印,而当天修的版式只在打印代理那份 PDF 里;
 * 所以这里同步成同一套口径:
 * <ul>
 *   <li>**空行不印订单号**:纸表固定补到 8 行,以前空行也印 `GD-…-#1`,看着像有 8 行明细;</li>
 *   <li>**二维码缩小**:34mm → 24mm,并且从"绝对定位压在表格左上角"改成**表头左侧独立一块**
 *       (旧版二维码直接盖住表格前几行的订单号,截图里第一行看不见单号就是它);</li>
 *   <li>**行数不再截断**:旧代码 `Math.min(12, rows.length)` 把第 13 行起丢掉;
 *       现在一页 10 行、超出换页(每页重复抬头/表头/签名),右上角标「第 n/N 页」。</li>
 *   <li>**列多了「物料编码」**(2026-12-03 用户口径「所有打印的领料单和退料单都要在订单号
 *       后面都要带有物料编码」):默认八列,物料编码紧跟订单号;`表头` 覆盖的老调用方(混料单)
 *       仍是七列。</li>
 * </ul>
 *
 * @param {object} payload 与 printWoQr 同一份载荷(标题/工单号/工单行号/领料单号/领料部门/打印日期/明细)
 * @param {string} [qr] 二维码 dataURL(可空:空则只留框)
 * @returns {string} 可直接塞进打印层的 HTML(含 <style>)
 */
export function pickSlipHtml(payload, qr = '') {
  const p = payload || {}
  const woNo = String(p['工单号'] ?? '').trim()
  const line = Number(p['工单行号']) || 0
  const title = String(p['标题'] ?? '').trim() || '领料单'
  const outNo = String(p['领料单号'] ?? '').trim()
  const dept = String(p['领料部门'] ?? '').trim()
  const printDate = String(p['打印日期'] ?? '').trim() || new Date().toISOString().slice(0, 10)
  const rows = Array.isArray(p['明细']) ? p['明细'] : []
  const cell = (v) => (v === 0 || v ? esc(String(v)) : '')
  const fmtQty = (v) => (Number(v) > 0 ? String(Math.round(Number(v) * 10000) / 10000) : '')
  const woTag = woNo + (line ? '#' + line : '')

  // 2026-11-18:纸面可变文案(与打印代理同一套口径)
  //   混料单把七列列头换成 工单号/物料名称/规格/单位/计划用量/实际用量/备注,
  //   「领料部门」换成「生产线」,底部四条签名换成 配料人/复核人/工艺员/班长。
  //   取不到就回落到领料单默认值 —— 老调用方(其他领料/其他退料/生产退料)行为一字不变。
  const customHeads = Array.isArray(p['表头']) && p['表头'].length >= 7
  const heads = customHeads
    ? p['表头'].slice(0, 7).map((x) => String(x ?? ''))
    // 2026-12-03 用户口径:「所有打印的领料单和退料单都要在订单号后面都要带有物料编码」
    //   ⇒ 默认八列,「物料编码」紧跟「订单号」(编码由后端给:生产领料 = printPayload,
    //     其他领料/其他退料/生产退料 = /px/slip/rows 的 物料编码)。
    //   显式给了 `表头`(混料单那套七列)的老调用方仍走七列,一格都不动。
    : ['订单号', '物料编码', '材料名称', '规格', '单位', '请领数量', '实发数量', '备注']
  const deptLabel = String(p['部门标签'] || '').trim() || '领料部门'
  const signs = (Array.isArray(p['签名']) && p['签名'].length >= 4)
    ? p['签名'].slice(0, 4).map((x) => String(x ?? ''))
    : ['部门主管:', '仓库主管:', '领料人:', '仓管员:']

  const perPage = 10
  const pageCount = Math.max(1, Math.ceil(rows.length / perPage))
  const cards = []
  for (let pg = 0; pg < pageCount; pg++) {
    const slice = rows.slice(pg * perPage, (pg + 1) * perPage)
    // 纸表是固定 8 行格子:不足 8 行补空格子,**空行连订单号都不印**
    const n = Math.max(8, slice.length)
    let tbody = ''
    for (let i = 0; i < n; i++) {
      const r = slice[i]
      if (!r) {
        // 空行:整行留白(列数跟着表头走,七列/八列都不能错位)
        const blank = customHeads
          ? '<td></td><td></td><td></td><td></td><td class="num"></td><td class="num"></td><td></td>'
          : '<td></td><td></td><td></td><td></td><td></td><td class="num"></td><td class="num"></td><td></td>'
        tbody += `<tr>${blank}</tr>`
        continue
      }
      // 单元格顺序与上面的 heads 一一对应(默认八列 = 订单号/物料编码/材料名称/…)
      const cells = customHeads
        ? [`<td class="nw">${esc(woTag)}</td>`,
          `<td>${cell(r['材料名称'])}</td>`,
          `<td>${cell(r['规格'])}</td>`,
          `<td class="nw">${cell(r['单位'])}</td>`,
          `<td class="num nw">${fmtQty(r['请领数量'])}</td>`,
          `<td class="num nw">${fmtQty(r['实发数量'])}</td>`,
          `<td class="nw">${cell(r['备注'])}</td>`]
        : [`<td class="nw sm">${esc(woTag)}</td>`,
          `<td class="nw sm">${cell(r['物料编码'])}</td>`,
          `<td>${cell(r['材料名称'])}</td>`,
          `<td>${cell(r['规格'])}</td>`,
          `<td class="nw">${cell(r['单位'])}</td>`,
          `<td class="num nw">${fmtQty(r['请领数量'])}</td>`,
          `<td class="num nw">${fmtQty(r['实发数量'])}</td>`,
          `<td class="nw">${cell(r['备注'])}</td>`]
      tbody += `<tr>${cells.join('')}</tr>`
    }
    cards.push('<div class="card">'
      + '<div class="hd">'
      // 2026-11-16:没有再传码就**连框都不画** —— 以前空码也渲染一个 24mm 的方框,
      //   纸上是个莫名其妙的黑框(用户口径「二维码也不用打了」)。
      + (qr ? `<div class="qr"><img src="${qr}"/></div>` : '')
      + '<div class="hm">'
      + `<div class="no">No ${esc(outNo || '-')}</div>`
      + `<div class="t">${esc(title)}</div>`
      + `<div class="meta"><span>${esc(deptLabel)}:${esc(dept)}</span><span>日期:${esc(printDate)}</span></div>`
      + '</div>'
      + '</div>'
      + '<table>'
      // 2026-11-06:列宽重排 —— 订单号收窄、材料名称/规格加宽,长文本折行显示全(不再被省略号截断)
      // 2026-12-03:再多一列「物料编码」,总量恒为 100%:订单号/物料编码各 15% 并配 7.6pt 小字
      //   (那两列是编码串,8.5pt 在 15% 里会被省略号截断),剩下的宽度分给名称/规格。
      + '<colgroup>' + (customHeads
        ? '<col style="width:17%"><col style="width:19%"><col style="width:21%">'
          + '<col style="width:6%"><col style="width:12%"><col style="width:12%"><col style="width:13%">'
        : '<col style="width:15%"><col style="width:15%"><col style="width:16%"><col style="width:17%">'
          + '<col style="width:6%"><col style="width:10%"><col style="width:10%"><col style="width:11%">')
      + '</colgroup>'
      + `<thead><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>`
      + `<tbody>${tbody}</tbody>`
      + '</table>'
      + `<div class="sign">${signs.map((s) => `<span>${esc(s)}</span>`).join('')}</div>`
      + (pageCount > 1 ? `<div class="pg">第 ${pg + 1}/${pageCount} 页</div>` : '')
      + '</div>')
  }

  // 纸张 = 中一刀 210mm x 148.5mm 横打(2026-11-02 用户口径)
  const style = '<style>'
    + '@page{size:210mm 148.5mm;margin:0}'
    + '.card{width:210mm;height:148.5mm;box-sizing:border-box;padding:5mm 6mm;'
    + 'position:relative;page-break-after:always;background:#fff;'
    + 'font-family:"Microsoft YaHei",system-ui,sans-serif;color:#000}'
    + '.card:last-child{page-break-after:auto}'
    + '.hd{display:flex;gap:3mm;align-items:flex-start}'
    + '.qr{flex:none;width:24mm;height:24mm;border:0.35mm solid #000}'
    + '.qr img{width:100%;height:100%;display:block}'
    + '.hm{flex:1;min-width:0;position:relative}'
    + '.t{text-align:center;font-size:20pt;font-weight:700;letter-spacing:4mm;margin:1mm 0 0}'
    + '.no{position:absolute;right:0;top:2mm;font-size:11pt;font-weight:700}'
    + '.meta{display:flex;justify-content:space-between;margin-top:4mm;font-size:10.5pt}'
    + 'table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:1mm}'
    + 'th,td{border:0.3mm solid #000;padding:0.8mm 1.2mm;font-size:8.5pt}'
    + 'th{font-weight:700;text-align:center;height:7mm}'
    + 'td{height:6.4mm;word-break:break-all}'                       // 材料名称/规格:长了就折行,不再省略号截断
    + 'td.nw{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    // 编码串(订单号 / 物料编码)比正文更容易顶到格子边 ⇒ 单独降一档字号,宁可小一点也不截断
    + 'td.sm{font-size:7.6pt}'
    + 'td.num{text-align:right}'
    + '.sign{margin-top:2.5mm;font-size:10.5pt;display:flex;justify-content:space-between}'
    + '.pg{position:absolute;right:6mm;bottom:3.5mm;font-size:9pt}'
    + 'body{margin:0;background:#fff}'
    + '</style>'
  return style + cards.join('')
}

/**
 * 《成型配料记录》浏览器打印层(2026-11-18 第二轮)。
 *
 * 与打印代理的 {@code Send-MixSheetToPrinter} 是**同一张纸**:横板 A4(297×210mm)、
 * 17 列、左右两坨纵向合并格。放在这里是为了守住老规矩 ——
 * **没有打印电脑在线时现场至少还能用浏览器打印层打出来**(2026-11-02 吃过的亏)。
 *
 * 纸张/列宽/字号与代理那份对齐,不追求像素级一致,但换台机器看不能"少了列/折行错位"。
 *
 * @param {object} payload buildMixSlipPayload 的返回(含 纸面 与 明细)
 * @returns {string} 可直接塞进打印层的 HTML(含 <style>)
 */
export function mixSheetHtml(payload, label = (key) => key) {
  const p = payload || {}
  const sheet = (p['纸面'] && typeof p['纸面'] === 'object') ? p['纸面'] : {}
  const rows = Array.isArray(p['明细']) ? p['明细'] : []
  const val = (v) => String(v ?? '').trim()
  // 一页最多 8 个物料,多了续页;**不再补空行**(2026-12-07 用户报障:
  // 「为什么打印出来有空行」—— 纸样是 8 行格子,以前不足 8 行也照画满,5 个物料出来
  // 5 行数据 + 3 行空格,现场看着像"漏了 3 个物料"。现在有多少物料印多少行,
  // 合并格 / 表格边框都跟着实际行数走;明细为空时留 1 行(否则左右那十一格无处显示)。
  const PER_PAGE = 8
  const pageCount = Math.max(1, Math.ceil(rows.length / PER_PAGE))
  const heads = ['序号', '车间', '产品编号', '配方版本号', '物料编号', '物料名', '添加比例',
    '应投重量', '实投重量', '物料批次', '开始时间', '结束时间', '转速', '配料批次号',
    '物料水分', '配料人', '确认人']
  if (rows[0]?.本锅应投比例 != null) heads[6] = '配方 / 应投 / 实投'
  const ids = ['混料主单号', '混料记录号'].filter((k) => sheet[k])
    .map((k) => esc(label(k)) + ' ' + esc(val(sheet[k]))).join(' · ')
  // 与代理同一套列宽(单位:1/1088),按百分比落到 table-layout:fixed 上
  const colW = [40, 55, 72, 56, 84, 110, 55, 58, 58, 70, 88, 88, 40, 78, 48, 45, 45]
  const colTotal = colW.reduce((a, b) => a + b, 0)
  const leftVals = [val(sheet['序号']) || '1', val(sheet['车间']), val(sheet['产品编号']), val(sheet['配方版本号'])]
  const rightVals = [val(sheet['开始时间']), val(sheet['结束时间']), val(sheet['转速']),
    val(sheet['配料批次号']), val(sheet['物料水分']), val(sheet['配料人']), val(sheet['确认人'])]
  const rowKeys = ['物料编号', '物料名', '添加比例', '应投重量', '实投重量', '物料批次']

  const cards = []
  for (let pg = 0; pg < pageCount; pg++) {
    const slice = rows.slice(pg * PER_PAGE, (pg + 1) * PER_PAGE)
    // 实际印几行就画几行(只有"明细为空"这种极端情况补 1 行空行,让合并格有地方落)
    const n = Math.max(1, slice.length)
    const body = []
    for (let i = 0; i < n; i++) {
      const r = slice[i] || {}
      let tr = '<tr>'
      if (i === 0) {
        // 左四列 / 右七列:纵向合并整段(纸样就是"整张单只有一格")
        for (const v of leftVals) tr += `<td rowspan="${n}" class="mg">${esc(v)}</td>`
      }
      for (const k of rowKeys) {
        const v = k === '添加比例' ? mixRatioText(r) : val(r[k])
        tr += '<td>' + esc(v).replaceAll('\n', '<br>') + '</td>'
      }
      if (i === 0) {
        for (const v of rightVals) tr += `<td rowspan="${n}" class="mg">${esc(v)}</td>`
      }
      body.push(tr + '</tr>')
    }
    cards.push('<div class="card">'
      + `<div class="cap"><span class="t">${esc(val(sheet['标题']) || '成型配料记录')}</span>`
      + (ids ? '<span class="code">' + ids + '</span>' : '')
      + `<span class="code">${esc(label('文件编码'))} ${esc(val(sheet['文件编码']) || 'YJ-QR-147')}</span></div>`
      + '<table>'
      + '<colgroup>' + colW.map((w) => `<col style="width:${((w / colTotal) * 100).toFixed(3)}%">`).join('') + '</colgroup>'
      + `<thead><tr>${heads.map((h) => `<th>${esc(label(h))}</th>`).join('')}</tr></thead>`
      + `<tbody>${body.join('')}</tbody>`
      + '</table>'
      + (pageCount > 1 ? `<div class="pg">第 ${pg + 1}/${pageCount} 页</div>` : '')
      + '</div>')
  }

  const style = '<style>'
    // 2026-12-07:A4 横版改用**关键字 + 朝向**写法。以前写死 `297mm 210mm`(自定义尺寸),
    // 部分打印机驱动(OneNote / WPS 虚拟机)会把自定义尺寸丢掉、退回「A4 纵向」再缩放 ——
    // 现场看到的打印对话框就是「布局:纵向」。`A4 landscape` 是浏览器/驱动都认的标准纸型。
    + '@page{size:A4 landscape;margin:8mm}'
    + '.card{width:281mm;box-sizing:border-box;page-break-after:always;'
    + 'font-family:"Microsoft YaHei",system-ui,sans-serif;color:#000}'
    + '.card:last-child{page-break-after:auto}'
    + '.cap{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:2mm}'
    + '.t{font-size:15pt;font-weight:700;letter-spacing:1mm}'
    + '.code{font-size:8pt}'
    + 'table{width:100%;border-collapse:collapse;table-layout:fixed}'
    + 'th,td{border:0.3mm solid #000;padding:0.6mm 0.8mm;font-size:7pt;'
    // 2026-12-07:不再 break-all —— 时间「2026-12-04 13:16」会被劈成「…13:」/「16」、
    // 批次号「PL2612040001」被劈成「PL261204000」/「1」,纸上别人抄号都抄不全。
    // 改成只在**词边界**折行(空格/中文之间),装不下时最后才断词(overflow-wrap)。
    + 'text-align:center;vertical-align:middle;word-break:normal;overflow-wrap:break-word;line-height:1.25}'
    + 'th{font-weight:700;height:8mm;background:#fff}'
    + 'td{height:10mm}'
    // 合并格(左四 + 右七)原来 8pt:批次号「PL2611180001」在那 78/1089 的列宽里放不下,
    // 会被折成「PL261118000」+「1」(纸上抄号抄不全)。收到 7.4pt 正好一行放得下;
    // 打印代理那边是靠字号阶梯(9→8→7→6)自己缩,两边最终都是"一行印完"。
    + 'td.mg{font-size:7.4pt}'
    + '.pg{text-align:right;font-size:8pt;margin-top:1.5mm}'
    + 'body{margin:0;background:#fff}'
    + '</style>'
  return style + cards.join('')
}

/**
 * 排单计划纸表(2026-10-31;2026-11-04 标题/车间列头改为**按工序产线动态**)—— 照纸表出的整张报表。
 *
 * <p>用户口径演化:
 * <ul>
 *   <li>2026-10-31「这个需要能打出这样的报表形式,就在当前工单排产处实现即可,
 *       这样就不需要根据那个产线进行处理了」⇒ 取数走 `/px/scheduleBoard/planSheet`;</li>
 *   <li>2026-11-04「**当前在不同的工序产线显示的这个工序名称也要不同**」⇒ 纸表标题与「车间」列头
 *       不再写死「成型车间」,而是跟着**所打印产线的 生产车间**走:
 *       成型车间排单计划 / 切炭车间排单计划 / 组装车间排单计划…,列头同理(成型车间/切炭车间/组装车间)。
 *       解析见 {@link planSheetShop} / {@link planSheetTitle};取不到唯一车间时退回通用的
 *       「排单计划 / 生产车间」,不冒充某个车间。</li>
 * </ul>
 *
 * <p>版式照纸表:客户等级 / 客户名称 / 产品编号 / 型号 / 车间(产线) / 订单数量 / 生产计划数量 /
 * 工序未报工量 / 实际完成数量 / 交期 / 交期紧迫度 / 7天 / 15天 / 大于15 / 日期列(手写那几列 = 我们的日计划)。
 * <b>2026-11-13</b>:新增「订单数量」列(工单行 订单数量,缺省退回 需求数量)。
 * <b>2026-11-19</b>(用户口径「顺序按照订单数量,生产计划数量,未完成总数,实际完成数量」):
 *   四列固定顺序改为 订单数量 → 生产计划数量 → 工序未报工量 → 实际完成数量(先看下的多少,
 *   再看排多少、还差多少没报工、最后看做了多少)。
 * <b>2026-11-18</b>(用户口径「未完成总数修改为当前工序还缺少的数量,名字改为工序未报工量」
 * 「图一的应该是当前工序计划量-当前工序的报工数量」):
 *   原「未完成总数」= `未交量`(成品口径 = 排产 − 入库),与右邻「生产计划数量 / 实际完成数量」
 *   (工序口径)不在同一把尺上 —— 成型 0.5 的单会出现「计划 25 / 完成 0 / 未完成 50」对不上。
 *   现改为**工序未报工量** = 当前工序计划量 − 当前工序报工数量(见 {@link planSheetUnreportedQty});
 *   同批把「生产计划数量」也从 planSheet 的 `工序计划量` 收口到 `当前工序计划量`
 *   (两者在 plang 当前工序漂移时会跨道,实测会打出「计划 240 / 完成 280」)。
 *
 * <p>纸面是**固定版式事实**,文字不入 tt() 翻译层(ADR-0001)。
 *
 * <p><b>2026-11-05 版式重排</b>(用户口径:「当前这个报表已经调整不需要实现那么多天数,
 * 可以调整优化一下当前的这个表格和设计,不需要那么窄,看着很丑」)。
 * 起因:打印天数已收敛到 **1~10 天**(默认 3,见 {@link planSheetPrintDates}),但列宽算法还是
 * 为 16~31 天写的 —— 固定列被 `fixedScale` 一路压紧、长表头被挤成「生产计划数 / 量」这种断字竖条。
 * 现在按「少日期」重排:
 * <ul>
 *   <li><b>列宽</b>:日期列每天先给 ~6%(3~4 天时表头/4 位数字都放得下),剩余宽度**全给固定列**
 *       —— 天数越少固定列越宽(不再像 20+ 天那样每列只有 5~7mm);</li>
 *   <li><b>表头</b>:长表头用显式换行(生产计划/数量、实际完成/数量、成型交期/紧迫度),
 *       断行位置固定、不再出现掉单字的竖条;日期表头始终横排 nowrap;</li>
 *   <li><b>字号/行高/留白</b>:正文 10.5px(≈7.9pt)、表头 9.5px,行高跟二维码走,数字右对齐留内边距,
 *       表框加粗一档(A4 横向、页边距 8mm/6mm) —— 出纸不再是一堆贴边的 7px 小字;</li>
 *   <li>天数 >10 的入参一律只印前 10 列(打印入口本来就夹 1~10,这里再兜一层防脏数据)。</li>
 * </ul>
 */

/**
 * 排单计划该印哪个「车间/工序」名称(2026-11-04)。
 *
 * <p>取值优先级:① 调用方显式 `opts.shop`(工单排产页按**选中产线**的 `生产车间` 传,最准);
 * ② 行内若**唯一**有产线/工序归属(`生产车间` → `当前工序` → `工序` 依次取第一个非空值);
 * ③ 都取不到(或混打多个工序)⇒ 空串,由 {@link planSheetTitle} 退回通用标题 —— 不写死「成型」。
 *
 * @param {Array} rows 要打印的行
 * @param {Object} [opts] { shop }
 * @returns {string} 车间名(如「成型」「切炭」「组装」);未知时 ''
 */
export function planSheetShop(rows, opts = {}) {
  const explicit = String(opts?.shop ?? '').trim()
  if (explicit) return explicit
  const set = new Set()
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r) continue
    for (const k of ['生产车间', '当前工序', '工序']) {
      const v = String(r[k] ?? '').trim()
      if (v) { set.add(v); break }
    }
  }
  return set.size === 1 ? [...set][0] : ''
}

/** 车间词的**裸名**:去掉可能自带的「车间」后缀(档案里两种写法都出现过),避免「成型车间车间排单计划」 */
function planSheetShopWord(shop) {
  const s = String(shop || '').trim()
  return s.endsWith('车间') ? s.slice(0, -2).trim() : s
}

/** 纸表标题:车间已知 ⇒ 「<车间>车间排单计划」(例:切炭车间排单计划);未知 ⇒ 通用「排单计划」 */
export function planSheetTitle(shop) {
  const w = planSheetShopWord(shop)
  return w ? `${w}车间排单计划` : '排单计划'
}

/** 纸表「车间」列头:车间已知 ⇒ 切炭车间;未知 ⇒ 生产车间 */
function planSheetShopColumn(shop) {
  const w = planSheetShopWord(shop)
  return w ? `${w}车间` : '生产车间'
}

/**
 * 纸表「工序未报工量」= **当前工序计划量 − 当前工序报工数量**(2026-11-18 用户口径)。
 *
 * <p>用户口径:「排单计划中的未完成总数修改为当前工序还缺少的数量,名字改为工序未报工量」
 * 「图一的应该是当前工序计划量-当前工序的报工数量」。
 * 原列印的是 `未交量`(成品口径 = 排产 − 入库),与排单计划其它工序口径列不在同一把尺上。
 *
 * <p>取数(逐级回退,缺键不会印出 NaN/undefined):
 * <ul>
 *   <li><b>计划量</b> = 「当前工序计划量」= 台账该道计划数量(= 排产数量 × **该道换算率**);
 *       老接口没有该键时才回退 planSheet 合并的「工序计划量」/ 本线排产数量 / 排产数量;</li>
 *   <li><b>报工量</b> = 「当前工序完工量」(该道已审报工量,与「实际完成数量」同一列;
 *       老接口没有该键时回退「报工量」/「已报工」);</li>
 *   <li><b>结果</b> = max(0, 计划 − 报工):做够了/做超了都记 0,纸面不印负数。</li>
 * </ul>
 *
 * <p>🔴 为什么**不**优先用 planSheet 的「工序计划量」:该键来自日计划接口,按
 * {@code plang.[当前工序]} 取换算率 —— 而看板「当前工序」是台账里**最前面的已落实道**。
 * 两者不一致时(实测 GD-2026-11-0032:plang 还留着「成型」,台账已推进到「组装装箱」),
 * 「工序计划量」= 成型 240,而行上真实的当前工序计划量 = 装箱 480 ⇒ 纸面会打出
 * 「计划 240 / 完成 280」这种自相矛盾的数。列「生产计划数量」同样改用当前工序口径
 * ({@link PLAN_SHEET_BASE_COLS}),三列才自洽。
 *
 * @param {Object} row planSheet 的一行
 * @returns {number} 还差多少没报工(≥0,保留 4 位小数)
 */
export function planSheetUnreportedQty(row) {
  const r = row || {}
  const num = (v) => {
    const n = Number(v)
    return v == null || v === '' || Number.isNaN(n) ? 0 : n
  }
  const plan = num(r['当前工序计划量'] ?? r['工序计划量'] ?? r['本线排产数量'] ?? r['排产数量'])
  const done = num(r['当前工序完工量'] ?? r['报工量'] ?? r['已报工'])
  return Math.max(0, Math.round((plan - done) * 10000) / 10000)
}

/**
 * 固定列定义(2026-11-05 重排口径)。
 *
 * `w` = 基准宽度占比(固定列之间按比例分剩余宽度);`min` = 最小可读占比(内容长时保底);
 * `n` = 数字列(右对齐);`h` / `hOf(shop)` = 表头 HTML(**显式 `<br>` 换行** —— 断点固定,
 * 不再让浏览器把「生产计划数量」挤成「生产计划数/量」);`tOf(shop)` = 动态单行表头。
 */
const PLAN_SHEET_BASE_COLS = [
  // 现役 dm_kh.khjb 全空(2026-11-04 用户口径):勾选行这一列都没值时**默认不印**(hideIfEmpty)
  { t: '客户等级', w: 3, min: 2.6, hideIfEmpty: true, k: (r) => r['客户等级'] },
  { t: '客户名称', w: 10.5, min: 7.5, k: (r) => r['客户'] },
  // 主要信息(2026-11-01 用户口径「不是两张纸,当前同一行融合起来」):工单号融进本行
  { t: '单据编号', w: 10.5, min: 8, k: (r) => r['加工单号'] },
  { t: '产品编号', w: 5.8, min: 4.6, k: (r) => r['物料编码'] },
  { t: '型号', w: 7.2, min: 5.6, k: (r) => r['规格型号'] },
  // 车间(产线)列:表头随所打印的工序产线变 —— 成型车间 / 切炭车间 / 组装车间(2026-11-04)
  { t: '生产车间', w: 5.2, min: 4, k: (r) => r['生产线'], tOf: planSheetShopColumn },
  // 订单数量(2026-11-13 用户口径「所有生产工单排单计划增加『订单数量』这个字段」;
  //   2026-11-19 用户口径把四列顺序固定为「订单数量 → 生产计划数量 → 工序未报工量 → 实际完成数量」):
  //   取数:工单行自己的 订单数量(plang.xq_sl)优先;老数据/老接口没有该键时退回 需求数量
  //   (两者在"需求=转单量"的旧口径下同源,不会打出空列)。
  { t: '订单数量', w: 5, min: 4, k: (r) => fmtNum(r['订单数量'] ?? r['需求数量']), n: true },
  // 生产计划数量(2026-11-15 用户口径「排单计划中也需要修改」;2026-11-18 收口到「当前工序」):
  //   取**当前工序计划量**(= 台账该道计划数量 = 排产数量 × 该道换算率),与右邻「实际完成数量」
  //   (当前工序完工量,工序口径)同一把尺;
  //   🔴 不优先用 planSheet 合并的「工序计划量」:它按 `plang.当前工序` 取换算率,而看板当前工序
  //     是台账最前面的已落实道 ⇒ 两者不一致时(实测 GD-2026-11-0032:plang 停在成型、台账已到
  //     组装装箱)会打出「计划 240(成型)/ 完成 280(装箱)」。老接口缺键时逐级回退。
  { t: '生产计划数量', h: '生产计划<br>数量', w: 5.4, min: 4,
    k: (r) => fmtNum(r['当前工序计划量'] ?? r['工序计划量'] ?? r['本线排产数量'] ?? r['排产数量']), n: true },
  // 工序未报工量(2026-11-18 用户口径,原「未完成总数」改名并改口径;2026-11-19 移到生产计划数量之后):
  //   = 本工序计划量 − 本工序报工量,与左邻「生产计划数量」/右邻「实际完成数量」同一把工序尺;
  //   成品口径还剩多少看「订单数量」。表头断在「工序 / 未报工量」,不断单字。
  { t: '工序未报工量', h: '工序<br>未报工量', w: 5.6, min: 4.2,
    k: (r) => fmtNum(planSheetUnreportedQty(r)), n: true },
  { t: '实际完成数量', h: '实际完成<br>数量', w: 5.4, min: 4, k: (r) => fmtNum(r['当前工序完工量']), n: true },
  // 交期两列标题也随工序走(成型交期/切炭交期/组装交期…),旧写死「成型」会让切炭/组装的纸对不上
  { t: '交期', w: 5.4, min: 4,
    k: (r) => monthDay(r['交期'] || r['计划完工日期']),
    tOf: (shop) => { const w = planSheetShopWord(shop); return w ? `${w}交期` : '交期' } },
  { t: '交期紧迫度', w: 5.4, min: 4,
    k: (r) => (r['交期紧迫度'] == null ? '' : String(r['交期紧迫度'])), n: true,
    tOf: (shop) => { const w = planSheetShopWord(shop); return w ? `${w}交期紧迫度` : '交期紧迫度' },
    hOf: (shop) => { const w = planSheetShopWord(shop); return w ? `${esc(w)}交期<br>紧迫度` : '交期<br>紧迫度' } },
  { t: '7天', w: 3.4, min: 2.6, k: (r) => fmtNum(r['7天已排']), n: true },
  { t: '15天', w: 3.4, min: 2.6, k: (r) => fmtNum(r['15天已排']), n: true },
  { t: '大于15', w: 4, min: 3, k: (r) => fmtNum(r['大于15天已排']), n: true },
]

/** yyyy-MM-dd → M月D日(纸表写法);非法/空 → '' */
function monthDay(v) {
  const s = String(v ?? '').slice(0, 10)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  return m ? `${Number(m[2])}月${Number(m[3])}日` : s
}

/** yyyy-MM-dd → M/D(日期列多时的紧凑表头,例:10/29 —— 列宽只有 2%~3% 时"M月D日"排不下) */
function shortMonthDay(v) {
  const s = String(v ?? '').slice(0, 10)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  return m ? `${Number(m[2])}/${Number(m[3])}` : s
}

/**
 * yyyy-MM-dd 加/减 N 天 → yyyy-MM-dd。
 * ⚠ 用 Date.UTC 算,**别**用 `new Date(s)` + 本地时区再 `toISOString().slice(0,10)`
 *   —— 东八区会差一天(`toISOString` 是 UTC;页面「开工日期」的默认值就踩过这个坑)。
 */
export function ymdAddDays(v, n) {
  const s = String(v ?? '').slice(0, 10)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return ''
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  dt.setUTCDate(dt.getUTCDate() + Number(n || 0))
  return dt.toISOString().slice(0, 10)
}

/** 一张排单计划最多印多少天(防脏数据/超长交期把表撑爆;正常工单 1~16 天) */
export const MAX_SHEET_DAYS = 31

/** 连续日期窗口:start 起 days 天;start 非法 → 空数组 */
export function planSheetWindow(start, days = 5) {
  const s = String(start || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return []
  const n = Math.min(Math.max(Math.trunc(Number(days) || 5), 1), MAX_SHEET_DAYS)
  const out = []
  for (let i = 0; i < n; i++) out.push(ymdAddDays(s, i))
  return out
}

/**
 * 排单计划要印的日期列(2026-11-04 用户口径:「**打印的就按这些勾选的表中最前面的日期到最后的一个日期就行**」)。
 *
 * <p>= 勾选行(`pickPlanSheetRows` 之后的行)的 `日计划` 里出现过的日期,取**最前一个 → 最后一个**,
 * 中间没计划的日子也保留(空列,纸表可手填);**不再从今天起算**,所以历史计划(例:0227 的
 * 10-29~10-31)、跨月、以及未来都按数据自己说话。
 *
 * <p>边界:
 * <ul>
 *   <li>勾选行一个日计划都没有(例如刚排产、数量全空) ⇒ 退回「今天起 days 天」,不打出没有日期列的空表;</li>
 *   <li>跨度超过 {@link MAX_SHEET_DAYS} 天(脏数据/超长交期) ⇒ 截到**最近</b>的 31 天(保留最新进度);</li>
 *   <li>只认非零计划值:被清空的格子不算日期(与格子里显示的空一致)。</li>
 * </ul>
 *
 * @param {Array} rows  勾选后的行(每行带 `日计划`)
 * @param {string} today 后端返回的 `今天`(仅空计划时兜底用)
 * @param {number} days  兜底窗口天数(默认 5)
 */
export function planSheetDatesFromRows(rows, today = '', days = 5) {
  const ds = new Set()
  for (const r of Array.isArray(rows) ? rows : []) {
    const plan = r?.['日计划'] || {}
    for (const [d, v] of Object.entries(plan)) {
      const s = String(d || '').slice(0, 10)
      if (/^\d{4}-\d{2}-\d{2}$/.test(s) && Number(v || 0) !== 0) ds.add(s)
    }
  }
  const list = [...ds].sort()
  if (!list.length) return planSheetWindow(String(today || '').slice(0, 10), days)
  const first = list[0]
  const last = list[list.length - 1]
  // 跨度超上限 ⇒ 从"最后一个日期"往回取 MAX_SHEET_DAYS 天(保留最新进度,而不是最早那一段)
  const span = Math.round((Date.parse(last + 'T00:00:00Z') - Date.parse(first + 'T00:00:00Z')) / 86400000) + 1
  const start = span > MAX_SHEET_DAYS ? ymdAddDays(last, -(MAX_SHEET_DAYS - 1)) : first
  const out = []
  for (let d = start; out.length < MAX_SHEET_DAYS && d && d <= last; d = ymdAddDays(d, 1)) out.push(d)
  return out
}

/** 排单计划默认打印天数(2026-11-05 用户口径:「打印就显示 3 天(或 3~4 天),我们自己可以设置」) */
export const PLAN_SHEET_DEFAULT_DAYS = 3

/**
 * 排单计划一张纸最多印几个日期列(2026-11-05 重排时锁定上限 = 10)。
 *
 * <p>打印入口 {@link planSheetPrintDates} 已把天数夹在 1~10;这里给 {@link schedPlanSheetHtml}
 * 兜第二层 —— 万一有调用方直接塞超长 dates,也只印前 10 列,不会把版式压回 20+ 天的挤窄形态。
 */
export const PLAN_SHEET_MAX_PRINT_DAYS = 10

/**
 * 排单计划**实际要印的日期列**(2026-11-05 用户口径,取代 2026-11-04 的"最前→最后")。
 *
 * <p>客户原话:「打印的就是打印的时候显示 3 天或者是 3 天 4 天,这样子我们自己可以去设置。」
 * ⇒ 起点仍取勾选行日计划里**最早的日期**(历史计划照样补打),但往后**只连续印 N 天**;
 * N 由工单排产页「排单计划」右侧的设置按钮配置(默认 {@link PLAN_SHEET_DEFAULT_DAYS}=3,夹 1~10)。
 *
 * <p>为什么不再印整段:日期一多,A4 上只能把每列压到 5~7mm(表头折竖条/数字挤在一起),
 * 客户明确说"不需要这个超级长而且很丑的排版"。
 *
 * @param {Array} rows  勾选后的行(每行带 `日计划`)
 * @param {string} today 后端 `今天`(勾选行没有任何计划时从这里起算)
 * @param {number} days  打印天数(1~10,默认 3)
 * @returns {string[]} 连续 N 个 YYYY-MM-DD
 */
export function planSheetPrintDates(rows, today = '', days = PLAN_SHEET_DEFAULT_DAYS) {
  const num = Number(days)
  const n = Math.min(Math.max(Math.trunc(Number.isFinite(num) && num > 0 ? num : PLAN_SHEET_DEFAULT_DAYS), 1), 10)
  const all = planSheetDatesFromRows(rows, today, n)
  const start = all[0] || String(today || '').slice(0, 10)
  return planSheetWindow(start, n)
}

/** 取要打印的日期列:从今天起(含)最多 days 天;今天以后没有就退化成最后 days 天
 *  (2026-11-04 起出纸改走 {@link planSheetDatesFromRows};本函数保留给旧调用/兜底) */
export function planSheetDates(dates, today, days = 5) {
  const list = (Array.isArray(dates) ? dates : []).filter(Boolean).slice().sort()
  if (!list.length) return []
  const from = list.filter((d) => !today || d >= today)
  const pick = (from.length ? from : list).slice(0, days)
  return pick
}

/**
 * 排单计划·**勾选打印**(2026-11-03 用户口径「不是点击排单计划把目前生产线的所有单据打印,
 * 而是选择勾选几个打印几个」)—— 从接口返回的行里挑出**勾选的那些行**再出纸。
 *
 * <p>保持接口返回的行序(= 页面排产明细的顺序),不按勾选顺序重排;勾选为空 ⇒ 返回空数组
 * (由调用方提示"请先勾选",绝不悄悄退回"整条产线全打")。
 *
 * @param {Array} rows /px/scheduleBoard/planSheet 的 `行`(每行带 `行id`)
 * @param {Array} ids  勾选行的 `行id`(数字/字符串都认)
 */
export function pickPlanSheetRows(rows, ids) {
  const set = new Set((Array.isArray(ids) ? ids : [])
    .filter((x) => x != null && x !== '')
    .map((x) => String(x)))
  if (!set.size) return []
  return (Array.isArray(rows) ? rows : []).filter((r) => r && set.has(String(r['行id'])))
}

/**
 * 二维码列宽(百分比)。二维码本身尺寸由行数定(见下),列宽只需略大于码宽 + 内边距。
 * 2026-11-05 重排前它随天数在 4.6%~6.5% 间跳,现固定一档,版式才稳定。
 */
const QR_COL_W = 5.5

/**
 * 生成排单计划 HTML(纯函数,便于单测;真正出纸见 {@link printSchedPlanSheet})。
 * @param {Array} rows  /px/scheduleBoard/planSheet 的 `行`
 * @param {Array} dates 日期列(`日期`)
 * @param {Object} [opts] { today, days, shop, title } —— shop = 工序/车间名(2026-11-04 标题与车间列头随之变);
 *   title 可整串覆盖;都不传时从行内唯一 生产车间/当前工序/工序 推导,推导不到用通用标题
 */
export async function schedPlanSheetHtml(rows, dates, opts = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean)
  // 2026-11-04 用户口径「当前在不同的工序产线显示的这个工序名称也要不同」⇒ 纸表标题/车间列头跟着工序产线走
  const shop = planSheetShop(list, opts)
  const title = String(opts?.title ?? '').trim() || planSheetTitle(shop)
  // 日期列:opts.dates 由 WorkOrderBoard 用 planSheetPrintDates() 算好传进来(逐字用);
  //   不传时退回旧行为(今天起 days 天)。2026-11-05:打印天数已收敛到 1~10,这里再兜一层上限。
  const ds = (Array.isArray(opts.dates) && opts.dates.length
    ? opts.dates.filter(Boolean).slice()
    : planSheetDates(dates, opts.today || '', opts.days || 5)).slice(0, PLAN_SHEET_MAX_PRINT_DAYS)
  const n = ds.length
  // 2026-11-04 用户口径「客户等级这个列下不存在数据就默认隐藏了」:
  //   勾选行(本次要打的那些行)在该列**全部为空** ⇒ 这一列默认不印(不浪费纸面宽度)。
  const isEmptyCell = (v) => v == null || String(v).trim() === ''
  const cols = PLAN_SHEET_BASE_COLS.filter((c) => !(c.hideIfEmpty && list.every((r) => isEmptyCell(c.k(r)))))
  // ── 列宽(2026-11-05 重排)──
  // 口径:日期列**先给**每天 ~6%(3 天 18%、4 天 24%,表头横排 + 4 位数字都放得下;8 天以上总宽封顶 30%);
  //   剩下的宽度全给固定列 —— 天数越少固定列越宽,这就是"不再那么窄"的来源。
  //   旧算法反过来先按固定列吃满再分日期列,为 16~31 天让路时会把每列压到 5~7mm。
  const compact = n > 7
  const dateTotal = n ? Math.min(n * 6, 30) : 0
  const dateW = n ? dateTotal / n : 0
  const baseTotal = 100 - QR_COL_W - dateTotal
  const wSum = cols.reduce((a, c) => a + c.w, 0) || 1
  const scale = baseTotal / wSum
  // 最小可读宽度保底(2026-11-04 报障:23 天时数字列被压到 1.4%,「6000」压到邻列);保底后总和超了再等比缩回
  let fixedW = cols.map((c) => Math.max(c.w * scale, c.min || 0))
  const fwSum = fixedW.reduce((a, b) => a + b, 0)
  if (fwSum > baseTotal) fixedW = fixedW.map((w) => (w * baseTotal) / fwSum)
  // 二维码尺寸(口径演进:28px「太小」→ 60 → 52「略小」):行少 52px(≈13.8mm)不缩,行多时按行数适度收;
  //   行高跟二维码走(码 + 上下内边距),最少 42px —— 客户名/长型号折两行也放得下。
  //   ⚠ 能不能扫不只取决于大小:woQrImg 底图 300px、静区 2 模块(以前 108px/1 模块,打印发虚常扫不出)。
  const qrPx = list.length <= 5 ? 52 : list.length <= 8 ? 48 : list.length <= 14 ? 44 : 38
  const rowH = Math.max(42, qrPx + 8)
  const colgroup = '<colgroup>'
    + fixedW.map((w) => `<col style="width:${w.toFixed(2)}%"/>`).join('')
    + ds.map(() => `<col style="width:${dateW.toFixed(2)}%"/>`).join('')
    + `<col style="width:${QR_COL_W}%"/>`                 // 二维码(行尾)
    + '</colgroup>'
  // 表头:固定列 h/hOf 用**显式换行**(断点固定,不再出现「生产计划数/量」这种掉单字的竖条);
  //   日期表头**始终横排 nowrap**(2026-11-04 用户口径「日期不要竖排」),8 天以上改 M/D 紧凑写法。
  const headOf = (c) => (c.hOf ? c.hOf(shop) : (c.h || esc(c.tOf ? c.tOf(shop) : c.t)))
  const dateHeadFs = compact ? '8px' : '9.5px'
  const ths = cols.map((c) => `<th>${headOf(c)}</th>`).join('')
    + ds.map((d) => `<th class="dt" title="${esc(d)}">${esc(compact ? shortMonthDay(d) : monthDay(d))}</th>`).join('')
    + '<th>二维码</th>'
  // 二维码与「打印工单」同内容(公司代码@工单号@1000+行号),但**融进同一行**,不再另起一张纸
  const qrs = await Promise.all(list.map((r) => woQrImg({
    公司代码: r['公司代码'] || '', 工单号: r['加工单号'], 工单行号: r['工单行号'],
  })))
  const trs = list.map((r, i) => {
    const plan = r['日计划'] || {}
    return '<tr>'
      + cols.map((c) => {
        const v = c.k(r)
        return `<td${c.n ? ' class="r"' : ''}>${esc(v == null ? '' : v)}</td>`
      }).join('')
      + ds.map((d) => `<td class="r">${esc(fmtNum(plan[d]))}</td>`).join('')
      + `<td class="qr">${qrs[i] ? `<img src="${qrs[i]}"/>` : ''}</td>`
      + '</tr>'
  }).join('')
  // 字号/内边距:常规(≤7 天)正文 10.5px / 表头 9.5px;8 天以上降一档保一行(compact)
  const fs = compact ? '9px' : '10.5px'
  const thFs = compact ? '8px' : '9.5px'
  const pad = compact ? '2px 1px' : '3px 3px'
  return '<style>'
    + '@page{size:A4 landscape;margin:8mm 6mm}'
    + 'body{font-family:"Microsoft YaHei",system-ui,sans-serif;margin:0;color:#111}'
    + '.hd{text-align:center;margin:0 0 6px}'
    + '.hd .t{font-size:20px;font-weight:700;letter-spacing:5px}'
    + 'table{width:100%;border-collapse:collapse;table-layout:fixed;border:1.5px solid #222}'
    + `th,td{border:1px solid #000;padding:${pad};font-size:${fs};line-height:1.3;word-break:break-all;vertical-align:middle}`
    + `th{background:#f2f2f2;font-weight:600;text-align:center;font-size:${thFs};line-height:1.25;border-bottom:1.5px solid #222}`
    + `th.dt{white-space:nowrap;padding:3px 0;font-size:${dateHeadFs};line-height:1.15;letter-spacing:0}`
    + 'td.r{text-align:right;white-space:nowrap;padding-right:4px}'
    + `td.qr{text-align:center;padding:2px}td.qr img{width:${qrPx}px;height:${qrPx}px}`
    + `tbody tr{height:${rowH}px}`
    + '</style>'
    + `<div class="hd"><span class="t">${esc(title)}</span></div>`
    + '<table>' + colgroup + '<thead><tr>' + ths + '</tr></thead><tbody>' + trs + '</tbody></table>'
}

/** 工单二维码(与「打印工单」同一内容:公司代码@工单号@1000+行号);失败返回 '' */
async function woQrImg(row) {
  try {
    const lib = qrLib()
    if (!lib) throw new Error('qrcode lib unavailable')
    // width=300:按 13.8mm 打印仍等效 500+dpi(以前 108px 底图放大发虚);
    // margin=2:静区留 2 个模块,手机扫更稳(1 个模块时表格线贴着码,常扫不出)。
    return await lib.toDataURL(woQrText(row), { margin: 2, errorCorrectionLevel: 'M', width: 300 })
  } catch (e) {
    console.warn('[print-formats] 排单计划二维码生成失败:', e?.message || e)
    return ''
  }
}

/**
 * 排单计划整张 HTML(**单张纸**:纸表列 + 单据编号 + 行尾二维码,主要信息全融在同一行);
 * 单独导出便于单测/预览。用户口径:「不是这样实现,是当前同一行融合起来」。
 */
export async function schedPlanPrintHtml(rows, dates, opts = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean)
  if (!list.length) return ''
  return await schedPlanSheetHtml(list, dates, opts)
}

export async function printSchedPlanSheet(rows, dates, opts = {}) {
  const body = await schedPlanPrintHtml(rows, dates, opts)
  if (!body) return false
  // 2026-11-04:浏览器打印标题也跟工序产线走(与纸表标题同一份推导),不再固定「成型车间排单计划」
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean)
  const title = String(opts?.title ?? '').trim() || planSheetTitle(planSheetShop(list, opts))
  if (!printInPage(title, body)) {
    alert(PRINT_FAIL_MSG)
    return false
  }
  return true
}


