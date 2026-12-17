/**
 * shipNote.js — 「出货单」(销售出库单对外联单)版式与取数
 *
 * ── 用户口径(2026-11-28)──
 * 「现在需要同步下拉销售出库单,并且销售出库要打印报表,需求是分批次号的明细,
 *   根据同一物料成一行来打印。」
 *   ⇒ 明细在库里是**按批次/按行**的(同一物料可能有好几行),纸上要**同一物料合成一行**:
 *     数量求和,批号全部塞进「备注」列(逗号分隔、去重、保持出现顺序)。
 *   ⇒ 版式照用户给的纸样(出货单):公司抬头 + 客户编码/客户名称/出货日期 + 8 列明细 +
 *     合计行 + 说明 + 物流/仓管/财务/品质/客户 签字行 + 五联说明。
 *
 * ── 取数口径(为什么是这些键)──
 * 数据来自 `engine.getFormDescriptor(panelCode, code)`:`data` = 表头、`detailData` 首页签 = 明细行,
 * 两者都是**按 yj_field.label 命名的中文键**(不是物理列名)。所以这里读的是
 *   表头:单据编号 / 单据日期 / 客户 / 客户编码 / 销售订单号
 *   明细:存货编码 / 存货名称 / 规格型号 / 计量单位 / 数量 / 批次号(物理列 批号)/ 源单编号
 *   · 「订单编号」列 = 行级「源单编号」(= 金蝶 src_bill_no,即**销售订单号**),行上没有才退回表头
 *     「销售订单号」—— 用户纸样里同一张出库单的两行订单编号是不同的(R1=LZW-20261116-05、
 *     R2=LZW-20261127-02),说明它必须按行取,不能取表头。
 *   · 「产品整体规格」= 存货的 规格型号(如 `L: 275±0.5mm`),不是研发面板那个同名标签。
 *
 * ── 批号的两个坑(都按「别印废话」处理)──
 *   ① 金蝶对**无批次管理的商品**一律写占位批号 `PC0000`(见 AGENTS §2.4),MES 同步进来的行
 *      大批就是这个值 ⇒ 印在联单上等于没信息,故 PLACEHOLDER_BATCHES 里的值直接滤掉;
 *   ② 同一物料的多个批次**去重**(同批号出现两次多半是同批拆行),但**保持出现顺序**,
 *      不排序 —— 车间按先进先出登记,顺序本身有信息。
 *
 * ── 版面常量(改文案只动这里)──
 * 公司抬头与「说明」固定条款抄自用户纸样;签字行的人名是纸样上预印的(仓管 蒋小刚 / 财务 叶健乐 /
 * 品质 冯敏),换人只改 SHIP_NOTE_SIGNERS 一处(纸样本来就是预印联单,不是每次现填)。
 *
 * ── 2026-12-03 用户口径(两条)──
 * ①「9.5*5.5英寸」⇒ 纸型改成 **9.5in × 5.5in**(= 241.3 × 139.7mm,针式打印机那款两联/五联连续纸),
 *   不再是 A4 纵向。纸型只在 `@page` 写一次(见 {@link SHIP_NOTE_PAGE}),版式仍按内容自然高度、
 *   从上往下排(联单是预印纸,字段要贴纸面固定位置,不能垂直居中)。
 * ②「订单行号为0算赠品,金额为0,打印到货单(出货单)不与销售品合并」⇒ 赠品行**必须单独成行**,
 *   不能把数量并进同物料的销售行(并了以后纸上那行看着就是"卖"出去的数量,赠送那份的 0 金额
 *   在纸上无从体现,客户对账会当成多发了货)。判定见 {@link isGiftLine}。
 *   纸面**不印「赠品」字样**(同口径第二轮:「不用备注赠品,让他自己写就行」)—— 现场手写。
 */
// 相对路径 + 扩展名:本文件被 `node --test` 直接加载(不认 Vite 别名),见 print-formats.js 同款注释
import { sumKeepScale } from '../core/panel/sumTotals.js'
import { printInPage } from '../core/panel/printChannel.js'
import { paperCss } from '../core/panel/printProfile.js'

/** 公司抬头(与 print-formats.js 的 COMPANY 同源,这里只取出货单用到的四项) */
export const SHIP_NOTE_HEAD = {
  name: '惠州市银嘉环保科技有限公司',
  en: 'AGplus Technologies Co.,Ltd',
  tel: '0752-5583930',
  fax: '0752-5583930',
}

/** 占位批号:金蝶无批次商品统一填这个值,印在联单上没有意义 */
export const PLACEHOLDER_BATCHES = ['PC0000']

/**
 * 纸型(2026-12-03 用户口径「9.5*5.5英寸」;**2026-12-17 改按毫米 + 可打印区留边**)。
 *
 * 纸 = **241mm × 140mm**(9.5in × 5.5in)针式连续纸。
 * 🔴 2026-12-17 用户报「没有打印全,是不是太大了」:照片里左右两边的「序号」「备注」列被切掉。
 *   根因不是字号,而是**版面太宽**:针式机(LQ-635K 那类)可打印宽度只有约 **203mm**(8in),
 *   之前 `@page` 边距只有 8mm/4mm ⇒ 内容 225~233mm,超出的左右约 20mm 直接印不出来。
 *   现在左右各留 **21mm**(内容 241−42=**199mm**,比 203mm 可打印区再留 2mm 余量),
 *   上下各 5mm(内容高 130mm);版式列宽仍是百分比,自动跟着压进可打印区。
 *   ⇒ `@page{size:241mm 140mm;margin:5mm 21mm}`。
 *
 * ⚠ 纸变矮了(140mm 而非 A4 的 297mm):版式仍按内容自然高度从上往下排,**不要改成垂直居中** ——
 *   联单是预印纸,客户编码/客户名称/出货日期这些字段要贴纸面固定位置,居中会让纸面漂。
 * ⚠ 明细行多到一页放不下时,交给浏览器分页(thead 会自然重复),不在这里手工切页。
 */
export const SHIP_NOTE_PAGE = { size: '241mm 140mm', margin: '5mm 21mm' }

/** 赠品行在「备注」列的固定标记 —— **2026-12-03 已停用**(用户口径「不用备注赠品，让他自己写就行」),
 *  留常量是为了让别处别再自造一份;纸面现在只在**行**上把赠品与销售分开,不印任何标记字。 */
export const GIFT_NOTE = '赠品'

/**
 * 这一行是不是**赠品**(2026-12-03 用户口径「订单行号为0算赠品,金额为0」)。
 *
 * 两个信号都认,任一成立即赠品(金蝶不同接口给的字段不完全一致,别只认一个):
 *   ① 明细「是否赠品」(金蝶 `is_free`)为 true / 1 / 是 / y;
 *   ② 「销售订单行号」(物理列 `源单行号`,即金蝶 `src_seq`)= 0 —— 金蝶赠品行固定挂在订单第 0 行。
 *
 * 只用于**合并分组**:赠品行不许并进同物料的销售行(见文件头 2026-12-03 ②)。
 * 判 `源单行号` 时先掐空串(空串 `Number('')===0`,不掐会把它当赠品)。
 *
 * @param {Object} line 明细行(中文键)
 * @returns {boolean}
 */
export function isGiftLine(line) {
  if (!line) return false
  const flag = str(line['是否赠品'] ?? line['is_free']).toLowerCase()
  if (flag === 'true' || flag === '1' || flag === '是' || flag === 'y' || flag === 'yes') return true
  const seq = str(line['销售订单行号'] ?? line['源单行号']).trim()
  if (!seq) return false
  const n = Number(seq)
  return Number.isFinite(n) && n === 0
}

/**
 * 签字行:五格都有一条横线, **有预印人名的格 → 线在名字下面(名字压在下划线上)**;
 * 没名字的格(物流 / 客户)→ 空白横线,现场手填。
 *
 * 口径沿革(2026-11-28 用户三轮):
 *   ① 第一版只有 物流/客户 有线,线还浮在字中间 ⇒「这个横线有问题」→ 改贴基线;
 *   ② 第二轮「这3个也有横线」⇒ 三个具名格补线(当时补在名字**右边**);
 *   ③ 第三轮「横线是在名字下面的」⇒ 具名格的线改为**名字的下划线**(2026-11-28 定稿)。
 *
 * - `name` 非空 ⇒ 印成 `<span class="nm">蒋小刚</span>`,`.nm` 带 border-bottom(线跟着名字走,
 *   并留 `nw` 宽度下限让线比名字略宽,像联单上"名字写在横线上"的样子);
 * - `name` 为空 ⇒ `<i class="line" style="width:NNpx">` 空白手填线;
 * - `w` = 空白横线长度 / `nw` = 具名格下划线的最小宽度(px)。
 *
 * 🔴 别把线的样式改回 `height:1px + vertical-align:middle`(用户第一轮报的就是那个):
 * 那样线会浮在文字中间、不像下划线。
 */
export const SHIP_NOTE_SIGNERS = [
  { label: '物流', name: '', w: 92, nw: 0 },
  { label: '仓管', name: '蒋小刚', w: 0, nw: 76 },
  { label: '财务', name: '叶健乐', w: 0, nw: 76 },
  { label: '品质', name: '冯敏', w: 0, nw: 76 },
  { label: '客户', name: '', w: 120, nw: 0 },
]

/** 说明条款(用户纸样原文) */
export const SHIP_NOTE_NOTE = '说明：货物数量及规格请当面点清验收，有关质量问题交货三日内提出，逾期不予退货。'

/** 五联说明(用户纸样原文) */
export const SHIP_NOTE_COPIES = '第一联（白色）：财务　　第二、三联（红色、蓝色）：客户　　第四联（绿色）：仓管　　第五联（黄色）：客户签收回单'

const str = (v) => (v === null || v === undefined ? '' : String(v).trim())
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmtDate = (v) => (v === null || v === undefined || v === '' ? '' : String(v).slice(0, 10).replace('T', ' '))
const fmtNum = (v) => {
  if (v === null || v === undefined || v === '') return ''
  const n = Number(v)
  return Number.isNaN(n) ? String(v) : String(n)
}

/** 明细行的批号:label 是「批次号」,物理列叫「批号」。两种键都认(在线数据/探针数据都可能给) */
const batchOf = (line) => str(line?.['批次号']) || str(line?.['批号'])

/**
 * 明细行 → 出货单行(**同一物料合成一行**;赠品单独成行)。
 *
 * 合并键 = `存货编码 + 计量单位 + 是否赠品`:
 *   · **物料编码必须参与**(2026-12-03 用户口径:「产品编码都不一样怎么可以划分到一起……
 *     只要物料编码是参与的,批次号、仓位、仓库不区分」)⇒ 编码不同 = 两款货,各占一行;
 *     2026-12-03 曾试过按「名称+规格」合并(把同一款货的多个编码并一行),用户当场否掉,别再来一遍;
 *   · 计量单位参与:同一物料偶尔两种单位并存(件/支),数量直接相加会算错;
 *   · **批次号 / 仓位 / 仓库 故意不进键**(2026-12-03 用户口径:「这个到货单合并打印主要是解决
 *     不同批次号和不同仓位的明细问题」):库里一条明细 = (物料, 仓库, 仓位, 批次) 的组合,
 *     同一物料在一张单上常被拆成 3~6 行,**纸上只要一行** —— 批次去重后进「备注」列,
 *     仓位/仓库属于内部拣货信息,不印在客户联单上;
 *   · **赠品要再分一档**(2026-12-03 用户口径「打印到货单不与销售品合并」):同一物料既有卖 1035 支、
 *     又有送 5 支时,并成 1040 支会把赠送藏进卖的数量里,纸上就没法说明这 5 支是 0 金额的赠品;
 *     ⇒ 赠品只在"是否赠品"这一档上分开,批次/仓位照样并进同一行;
 *   · 编码与名称都为空的行跳过(明细区常见的占位空行 / 手工加行)。
 *
 * @param {Array<Object>} lines 明细行(中文键)
 * @param {Object} [doc] 表头(取「销售订单号」作订单编号兜底)
 * @returns {Array<{订单编号:string,产品编码:string,产品种类:string,产品整体规格:string,数量:number|null,单位:string,备注:string}>}
 */
export function shipNoteRows(lines, doc = {}) {
  const out = []
  const byKey = new Map()
  // 表头「销售订单号」在多单合并时是「首个订单…」的展示口径(见 deploy/sync-core.mjs saleOutOrderNo):
  // 纸上不能印省略号(用户看到的应是具体订单号),故兜底取值先去掉尾部 `…`/`...` —— 只留首个订单号。
  const headOrder = str(doc?.['销售订单号']).replace(/(…|\.\.\.)\s*$/, '').trim()
  const list = (Array.isArray(lines) ? lines : []).filter(Boolean)
  // 同一物料的键:**编码 + 单位**(编码为空才退回名称;批次/仓位/仓库不进键,见函数头口径)
  const matKey = (code, name, unit) => (code || name) + '\u0001' + unit

  // 第一遍:每个物料(不分赠品)首个「源单编号」。
  // 2026-12-03 实测(正式库 XSCK-20270901-00001):赠送行在金蝶是「订单行号 0」,**行上不带源单号**,
  // 直接用表头兜底会把它印成表头里那个「首个订单」—— 同张单里 A-48-12 的赠品被印成 A-48-01 的订单号
  // (XQ-20260715-01),而它其实随 A-48-12 那张单(XQ-20260807-01)一起出。⇒ 赠品行的订单号
  // 先取**同物料的销售行**,取不到才退回表头(老 MES 单整单都没有源单号,行为不变)。
  const orderOfMaterial = new Map()
  for (const line of list) {
    const order = str(line['源单编号'])
    if (!order) continue
    const k = matKey(str(line['存货编码']), str(line['存货名称']), str(line['计量单位']))
    if (!orderOfMaterial.has(k)) orderOfMaterial.set(k, order)
  }

  for (const line of list) {
    const code = str(line['存货编码'])
    const name = str(line['存货名称'])
    if (!code && !name) continue // 空行
    const unit = str(line['计量单位'])
    const gift = isGiftLine(line)
    const k = matKey(code, name, unit)
    const key = k + (gift ? '\u0001gift' : '')
    let row = byKey.get(key)
    if (!row) {
      row = {
        订单编号: '',
        产品编码: code || name,
        产品种类: name,
        产品整体规格: str(line['规格型号']),
        数量: null,
        单位: unit,
        备注: '',
        // 内部暂存:算合计与拼备注用,出参时删掉
        _qty: [],
        _orders: [],
        _batches: [],
      }
      byKey.set(key, row)
      out.push(row)
    }
    row._qty.push(line['数量'])
    const order = str(line['源单编号']) || orderOfMaterial.get(k) || headOrder
    if (order && !row._orders.includes(order)) row._orders.push(order)
    const batch = batchOf(line)
    if (batch && !PLACEHOLDER_BATCHES.includes(batch) && !row._batches.includes(batch)) row._batches.push(batch)
  }
  return out.map((r) => ({
    订单编号: r._orders.join(', '),
    产品编码: r.产品编码,
    产品种类: r.产品种类,
    产品整体规格: r.产品整体规格,
    数量: sumKeepScale(r._qty) ?? 0,
    单位: r.单位,
    // 「备注」列只放批号(2026-12-03 用户口径:「不用备注赠品，让他自己写就行」——
    //  赠品与销售品仍分成两行,但纸上不印「赠品」字样,由现场手写/自备标记)
    备注: r._batches.join(', '),
  }))
}

/** 合计数量(逐行求和;口径与明细一致,不重算原始行) */
export function shipNoteTotal(rows) {
  const list = Array.isArray(rows) ? rows : []
  return sumKeepScale(list.map((r) => r['数量'])) ?? 0
}

/**
 * 出货单 HTML(纯函数:不碰 DOM,可单测)。
 * 版式常量按用户纸样:8 列 + 合计行 + 说明 + 签字行 + 五联说明;
 * 纸型 = {@link SHIP_NOTE_PAGE}(9.5in × 5.5in 联单纸,2026-12-03 用户口径),
 * 可被 `opts.paper` 覆盖(取值见 printProfile.PRINT_PAPERS:auto/autoP/autoL/A4/A4L/ROLL241/ROLL241P)。
 *
 * @param {Object} doc 表头(中文键)
 * @param {Array<Object>} lines 明细行(中文键)
 * @param {{paper?: string}} [opts] 纸型/方向;`auto` = 跟随打印机默认纸型与方向
 */
export function shipNoteHtml(doc, lines, opts) {
  const d = doc || {}
  const rows = shipNoteRows(lines, d)
  const total = shipNoteTotal(rows)
  // 明细有几行就印几行(**不铺空行**):用户纸样只有 2 行明细、下面直接就是合计行,
  // 铺空行会让「合计」离明细太远、像漏填(退货单/送货单那两张是手写预留行,这里不是)。
  // 代码格(订单编号 / 产品编码):**单个**代码 → nowrap 整串不折行(用户 2026-12-02 截图里
  // `LZW-20261022-0` / `3` 被 word-break 拆开、看着像两张单,就是这条没加);
  // **多个**代码时(「LYZ-20261119-01, LYZ-20261114-01」/「A-32-31、A-32-33」)每个代码包一层 `.cd`
  // (自身 nowrap),**只允许在分隔符处换行** —— 否则 word-break:break-all 会把编码拆成 "A-32-" / "33";
  // 且不改回 nowrap:2026-12-03 实测两个订单号合计 55mm 塞进 38mm 的格子,会顶出格子 18mm 压到下一列。
  const codeCell = (v, sep) => {
    const parts = String(v).split(sep).map((s) => s.trim()).filter((s) => s !== '')
    if (parts.length <= 1) return `<td class="nw">${esc(v)}</td>`
    return '<td>' + parts.map((c) => `<span class="cd">${esc(c)}</span>`).join(esc(sep)) + '</td>'
  }
  const trs = rows.map((r, i) => '<tr>'
    + `<td class="c">${i + 1}</td>`
    + codeCell(r['订单编号'], ', ')
    + codeCell(r['产品编码'], '、')
    + `<td>${esc(r['产品种类'])}</td>`
    + `<td>${esc(r['产品整体规格'])}</td>`
    + `<td class="r">${esc(fmtNum(r['数量']))}</td>`
    + `<td class="c">${esc(r['单位'])}</td>`
    + `<td>${esc(r['备注'])}</td>`
    + '</tr>').join('')
  // 五格都有线:具名格 = 名字带下划线(线在名字下面),空格 = 空白手签线(2026-11-28 定稿口径)
  const sign = SHIP_NOTE_SIGNERS.map((s) => `<span>${esc(s.label)}：`
    + (s.name
      ? `<span class="nm" style="min-width:${Number(s.nw) || 76}px">${esc(s.name)}</span>`
      : `<i class="line" style="width:${Number(s.w) || 90}px"></i>`)
    + '</span>').join('')
  return '<style>'
    // 默认纸型是 241×140 联单横向,左右各留 21mm 给针式机可打印区(203mm) ⇒ 内容宽 199mm。
    // ⚠ opts.paper 若传 ROLL241(printProfile),会追加 `@page{size:241mm 140mm;margin:4mm}` ——
    //   margin 也被盖回 4mm 会重新顶出可打印区;出货单调用方现在固定不传 opts.paper(见 PanelxList)。
    // (同级 @page 后写者胜):`auto` ⇒ size:auto 跟随打印机;`ROLL241P` ⇒ 140×241 纵。
    + `@page{size:${SHIP_NOTE_PAGE.size};margin:${SHIP_NOTE_PAGE.margin}}`
    + paperCss(opts?.paper)
    // 字号/间距按**140mm 高**的联单纸重排(2026-12-03):A4 那套在窄纸上"抬头占掉 1/3 张",
    // 实测 6 行明细就到 120mm ⇒ 8 行就溢出到第二张。这里只压**垂直留白与表内 padding**,
    // 列与文案一字不动:同口径下 6 行 ≈ 92mm,10 行 ≈ 114mm,一张打完(实测见文档 §7.3)。
    + '.hd{text-align:center}'
    + '.hd .cn{font-size:17px;font-weight:700;letter-spacing:2px}'
    + '.hd .en{font-size:11px;margin:1px 0}'
    + '.hd .tel{font-size:10px;margin-bottom:4px}'
    + 'h1{font-size:15px;text-align:center;margin:2px 0 6px;letter-spacing:10px;font-weight:700}'
    + '.top{display:flex;gap:10px;margin-bottom:3px;font-size:11px}'
    + '.top .f{white-space:nowrap}'
    + '.top .v{display:inline-block;border-bottom:1px solid #333;padding:0 6px 1px;min-width:70px}'
    + '.top .grow{flex:1}'
    + 'table{width:100%;border-collapse:collapse;table-layout:fixed}'
    + 'th,td{border:1.5px solid #000;padding:2px 4px;font-size:12px;word-break:break-all;vertical-align:middle}'
    + 'th{background:#f4f4f4;font-weight:600;text-align:center}'
    + 'td.r{text-align:right}td.c{text-align:center}'
    // 一行明细尽量不跨页断开(长产品种类会折行,折行的一半留在上一张纸上最难看)
    + 'tr{break-inside:avoid}'
    // 代码列不断行(见上面 订单编号 的注释):窄了就让字挤一点,不拆成两行
    + 'td.nw{white-space:nowrap;word-break:normal}'
    // 多编码格里的单个编码不拆开(换行只允许发生在「、」上)
    + '.cd{display:inline-block;white-space:nowrap}'
    + 'tr.sum td{font-weight:600}'
    // 页脚三段(说明 / 签字行 / 五联):各留一点间距,不再挤成一坨;
    // 手签横线用 `height:1em + vertical-align:baseline` 压在文字基线上(原来 1px+middle 会浮在字中间)
    + '.note{margin-top:6px;font-size:10.5px;line-height:1.6}'
    + '.sign{display:flex;align-items:baseline;gap:10px;margin-top:5px;font-size:11px;line-height:1.6}'
    + '.sign span{flex:1;white-space:nowrap}'
    + '.sign i.line{display:inline-block;height:1em;vertical-align:baseline;border-bottom:1px solid #333;margin-left:4px}'
    // 具名格:名字压在下划线上(`.nm` 自身带 border-bottom,线跟着名字走、且比名字略宽)
    + '.sign .nm{display:inline-block;vertical-align:baseline;text-align:center;font-weight:600;'
    + 'line-height:1.25;padding:0 8px 1px;border-bottom:1px solid #333}'
    + '.copies{margin-top:5px;font-size:10px;line-height:1.5;color:#222}'
    + '</style>'
    + '<div class="hd"><div class="cn">' + esc(SHIP_NOTE_HEAD.name) + '</div>'
    + `<div class="en">${esc(SHIP_NOTE_HEAD.en)}</div>`
    + `<div class="tel">电话：${esc(SHIP_NOTE_HEAD.tel)}／传真：${esc(SHIP_NOTE_HEAD.fax)}</div></div>`
    + '<h1>出货单</h1>'
    + '<div class="top">'
    + `<span class="f">客户编码：<span class="v">${esc(d['客户编码'])}</span></span>`
    + '<span class="grow"></span>'
    + `<span class="f">客户名称：<span class="v">${esc(d['客户'])}</span></span>`
    + '<span class="grow"></span>'
    + `<span class="f">出货日期：<span class="v">${esc(fmtDate(d['单据日期']))}</span></span>`
    + '</div>'
    + '<table>'
    + '<colgroup>'
    // 纸宽从 A4 的 190mm 变成 9.5in 的 225mm(扣边距):订单编号/产品种类各让一点给代码列,
    // 让「LZW-20261022-03」这种订单号能整串放下(配合 td.nw 不断行);
    // 产品编码留 13% —— 同款货多编码时要写「A-32-31、A-32-33」
    + '<col style="width:5%"/><col style="width:17%"/><col style="width:13%"/>'
    + '<col style="width:20%"/><col style="width:16%"/><col style="width:8%"/>'
    + '<col style="width:6%"/><col style="width:15%"/>'
    + '</colgroup>'
    + '<thead><tr>'
    + ['序号', '订单编号', '产品编码', '产品种类', '产品整体规格', '数量', '单位', '备注']
      .map((h) => `<th>${esc(h)}</th>`).join('')
    + '</tr></thead><tbody>' + trs
    + '<tr class="sum"><td colspan="5" class="c">合计</td>'
    + `<td class="r">${esc(fmtNum(total))}</td><td></td><td></td></tr>`
    + '</tbody></table>'
    + `<div class="note">${esc(SHIP_NOTE_NOTE)}</div>`
    + `<div class="sign">${sign}</div>`
    + `<div class="copies">${esc(SHIP_NOTE_COPIES)}</div>`
}

/**
 * 打印出货单(页面内打印层 + window.print(),与全系统同一条出纸通道)。
 * @param {Object} doc 表头(中文键)
 * @param {Array<Object>} lines 明细行(中文键)
 * @param {{paper?: string}} [opts] 纸型/方向(见 {@link shipNoteHtml})
 * @returns {boolean} true=已交给浏览器打印
 */
export function printShipNote(doc, lines, opts) {
  const no = str(doc?.['单据编号']) || str(doc?.['编号']) || ''
  // opts.paper 既写进 HTML 的 @page(后写者胜),也交给 printInPage(同一条规则再兜一次,幂等)
  const ok = printInPage('出货单-' + no, shipNoteHtml(doc, lines, opts), opts)
  if (!ok) alert('打印失败:浏览器阻止了打印,请允许本页面弹出打印对话框')
  return ok
}
