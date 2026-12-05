/**
 * semiLabel.js — 「手机扫码 · 半成品打印」的**纯逻辑**(2026-12-05,同日第二轮按用户样张重做)
 *
 * 【用户口径 2026-12-05 第二轮】
 *   「半成品打印的标签长这样,不用供应商,数量改为重量。
 *    打印的二维码信息是物料编码+批次号+重量。」
 *   ⇒ 版式照样张:细边框 + 六行「标签:值(带下划线)」+ 右下角二维码;
 *     **去掉「供应商名称」**、**「数  量」改成「重  量」**;
 *     二维码内容 = `物料编码|批次号|重量`。
 *
 * 【与扫码端的契约(最容易踩的一条)】
 *   现场三种码并存,都要能扫:
 *     ① 物料编码
 *     ② 物料编码|批次号|数量
 *     ③ 物料编码|批次号|重量(本标签出的就是这一种)
 *   ⇒ 码制必须落在 {@code business/scanPick.parseBarcode} 认得的形态里(第 3 段 = 正数);
 *     多一段会被判 `too-many` 直接拒掉 —— 这条有单测钉着(semiLabel.test.js)。
 */

/** 纸面大标题(不印在纸上,只作打印任务名/文件名) */
export const LABEL_TITLE = '半成品标签'

/**
 * 标签纸尺寸(mm)。
 *
 * 用户给的是**竖版单张贴纸**(内容占上半、二维码在右下)。纸型随现场标签机有差异,
 * 换纸只改这一行:`@page` 与标签盒都用它,内容按比例自适应。
 */
export const LABEL_SIZE = Object.freeze({ w: 100, h: 120 })

/**
 * 标签二维码内容 = `物料编码|批次号|重量`。
 *
 * ⚠ 三段制**必须与扫码端同构**(`scanPick.parseBarcode` 第 ② 种形态,第 3 段要能被 Number 解析成正数)。
 *  - 批次为空 ⇒ 中间段留空(`编码||重量`),扫码端照样拆成 3 段(code/batch=''/qty);
 *  - 重量为空或 ≤0(异常数据)⇒ 只给 `编码|批次` 两段,不让一个坏数把整张码变成扫不动的码。
 *
 * @param {string} code 物料编码
 * @param {string} batch 批次号(可空)
 * @param {number|string} weight 本件重量
 * @returns {string} 例 'CB-001|SX-20261205|1.5'
 */
export function qrTextOf(code, batch, weight) {
  const c = String(code ?? '').trim()
  const b = String(batch ?? '').trim()
  const w = Number(weight)
  if (!c) return ''
  const hasWeight = Number.isFinite(w) && w > 0
  if (!hasWeight) return b ? `${c}|${b}` : c
  return `${c}|${b}|${fmtWeight(w)}`
}

/** 重量文案:去掉无意义尾随 0(标签上印 1.5 / 2.25 / 86.172) */
export function fmtWeight(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  const s = (Math.round(v * 1000) / 1000).toFixed(3)
  return s.replace(/\.?0+$/, '')
}

/** 件汇总:件数 / 件重合计 / 未打印件数(判据只认件上的 打印次数) */
export function pieceSummary(pieces) {
  const list = Array.isArray(pieces) ? pieces : []
  let sum = 0
  let pending = 0
  for (const p of list) {
    const w = Number(p?.重量)
    if (Number.isFinite(w)) sum += w
    if (!(Number(p?.打印次数) > 0)) pending += 1
  }
  return { 件数: list.length, 件重合计: Math.round(sum * 10000) / 10000, 未打印件数: pending }
}

/** 纸面上「生产日期」的取值:yyyy-MM-dd(没有就给空串,由人手工填) */
function dateOnly(v) {
  const s = String(v ?? '').trim()
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/)
  return m ? m[1] : ''
}

/**
 * 一件半成品 → 一张标签的数据(键名中文 —— 与全项目数据键一致,ADR-0001)。
 *
 * 六行与用户样张逐行对应(去掉「供应商名称」那行):
 * <pre>
 *   订单编号 / 物料编码 / 物料规格 / 重  量 / 批  次 / 生产日期
 * </pre>
 *
 * <p>🔴 2026-12-06 第二轮用户口径:「订单编号应该是工单号+工单行号」⇒ **订单编号 = `工单号#行号`**
 * (与纸面其他单据同一个拼法,见 `print-formats.woTag`)。工单号取不到时才退回混料单号,
 * 保证这一行不会空着。
 *
 * <p>🔴 2026-12-06 用户口径:「批次号和生产日期按对半成品秤重的那天算,后面补打印的都是
 * 第一次生成的重量」。⇒ **批次 / 生产日期 / 重量一律取这一件自己的值**(件是第一次称重时落库的),
 * 只有老件(升级前没有这两个字段)才回落到整单抬头 / 打印当天。
 * 这样"补打印"印出来的永远是第一次称重那一套,不会因为隔几天补打就把日期改掉。
 *
 * @param {object} piece 件行({行id, 序号, 重量, 批次号?, 生产日期?, 二维码内容?})
 * @param {object} doc 单据抬头({混料单号, 工单号, 工单行号, 产品编码, 产品名称, 规格型号, 计量单位, 批次号})
 * @param {{qrImage?:string, at?:string}} [opt] qrImage = 二维码 dataURL;at = 打印时刻(仅老件兜底用)
 */
export function buildLabel(piece, doc, opt = {}) {
  const d = doc || {}
  const p = piece || {}
  const code = String(d.产品编码 ?? '').trim()
  // 批次:件优先(称重当天生成),老件才用抬头的
  const batch = String(p.批次号 ?? '').trim() || String(d.批次号 ?? '').trim()
  const weight = Number(p.重量) || 0
  const at = String(opt.at ?? '').trim()
  const woNo = String(d.工单号 ?? '').trim()
  const woLine = Number(d.工单行号) || 0
  return {
    标题: LABEL_TITLE,
    序号: Number(p.序号) || 0,
    // 订单编号 = 工单号#行号(与纸面其他单据同一拼法);工单号缺失才退回混料单号
    订单编号: woNo ? (woLine > 0 ? `${woNo}#${woLine}` : woNo)
      : String(d.混料单号 ?? d.单据编号 ?? '').trim(),
    物料编码: code,
    物料名称: String(d.产品名称 ?? '').trim(),
    物料规格: String(d.规格型号 ?? '').trim(),
    重量: weight,
    计量单位: String(d.计量单位 ?? '').trim(),
    批次: batch,
    // 生产日期 = 这件**称重那天**;老件没这个字段才退回打印当天
    生产日期: dateOnly(p.生产日期) || dateOnly(at),
    打印时间: at,
    工单号: woNo,
    工单行号: woLine,
    混料单号: String(d.混料单号 ?? d.单据编号 ?? '').trim(),
    二维码内容: String(p.二维码内容 ?? '').trim() || qrTextOf(code, batch, weight),
    二维码图: String(opt.qrImage ?? ''),
  }
}

/** HTML 转义(名称/批次都来自现场数据,不转义会被 `<` 这类字符打断排版) */
function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 一张/多张半成品标签的打印 HTML(照用户样张:细边框 + 六行带下划线的值 + 右下角二维码)。
 *
 * <p>一件一页:`page-break-after` 拆页,热敏标签机「出一页 = 出一张」。
 *
 * @param {Array<object>} labels {@link buildLabel} 的结果数组
 * @param {{w?:number,h?:number}} [size] 覆盖纸型(mm)
 * @returns {string} 可直接交给 printInPage 的 HTML
 */
export function semiLabelHtml(labels, size = {}) {
  const list = (Array.isArray(labels) ? labels : []).filter((l) => l && (l.物料编码 || l.物料名称))
  const w = Number(size.w) > 0 ? Number(size.w) : LABEL_SIZE.w
  const h = Number(size.h) > 0 ? Number(size.h) : LABEL_SIZE.h
  // 🔴🔴 2026-12-08 用户报障:「标识卡打印,**偶数页会出现空页**」—— 浏览器这条通道的根因在这里。
  //
  //   改之前的写法是 `.lbl{width:100mm;height:120mm;border:0.35mm solid;padding:…;page-break-after:always}`。
  //   看着对,实际叠了三个坑:
  //     ① **每张无条件强制分页**(`page-break-after:always`)+ 末尾内容:最后一张后面被 `:last-child`
  //        改成 auto 只是"不分页",但打印层(`#yj-print-host`)是个普通块,强制 break 之后那一页
  //        仍会被算进去 ⇒ 一张标签 = 2 页,**空页全在偶数位**;
  //     ② **盒高 = 纸高**:`height:120mm` 再叠 `border`/`padding`,只要 `box-sizing` 没兜住,
  //        盒子的外边尺寸就超过 120mm ⇒ 引擎把一张标签断成两页,第二页空白;
  //     ③ 纵向 `flex` 容器里的强制分页在 Blink 上会额外生成分页点。
  //
  //   ⇒ 现在(三条一起才成立,实测见 tools/archive/_semi-label-blank-page-20261208/):
  //     ① 分页**只加在"后面还有标签"的那张上**(`.lbl:not(:last-child)`),最后一张不分页 ⇒ 末尾不多纸;
  //     ② 盒高**仍写死毫米**(`height:120mm`)—— ⚠ 不能用 `height:100%`:父级没有确定高度,
  //        实测标签会被压成 189px(纸高 453px),整个版面塌掉;
  //     ③ `box-sizing:border-box`(文件顶部 `*` 规则已给)保证边框/内边距算在 120mm **里面**,
  //        再加 `max-height` 兜一层,物理上不可能超出一页;`break-inside:avoid` 不许被劈开。
  //   ⚠ 纸型仍是 `@page{size:100mm 120mm;margin:0}`;真实标签机的纸不一样就改 `LABEL_SIZE` 那一行。
  const style = ''
    + `@page{size:${w}mm ${h}mm;margin:0}`
    + '*{box-sizing:border-box}'
    + 'html,body{margin:0;padding:0}'
    + 'body{font-family:"Microsoft YaHei","PingFang SC",Arial,sans-serif;color:#000}'
    // 整张贴纸:细边框 + 内容自上而下排,二维码贴右下
    + `.lbl{position:relative;width:${w}mm;height:${h}mm;max-height:${h}mm;`
    + 'border:0.35mm solid #000;padding:9mm 8mm 6mm;overflow:hidden;'
    + 'break-inside:avoid;page-break-inside:avoid;'
    + 'display:flex;flex-direction:column}'
    // 只在"后面还有标签"时分页;最后一张不分页(否则末尾必多一张白纸)
    + '.lbl:not(:last-child){break-after:page;page-break-after:always}'
    + '.rows{display:flex;flex-direction:column;gap:3.4mm}'
    // 一行 = 「标签:值」,标签 4 字宽(与样张「数  量」对齐感一致),值带下划线
    + '.row{display:flex;align-items:flex-end;gap:1.5mm;font-size:3.6mm;line-height:1.15}'
    + '.row .k{flex:none;width:22mm;white-space:pre;letter-spacing:0.2mm}'
    + '.row .v{flex:1;min-width:0;padding:0 1mm 0.6mm;border-bottom:0.3mm solid #000;'
    + 'font-weight:600;word-break:break-all}'
    + '.row .v.empty{font-weight:400}'
    + '.qr{position:absolute;right:8mm;bottom:8mm;display:flex;align-items:center;justify-content:center}'
    + '.qr img{width:24mm;height:24mm;display:block}'
    + '.qr .none{width:24mm;height:24mm;border:0.3mm dashed #999}';

  // 七行文案(2026-12-07 用户口径:「第一个是混料编号,第二个才是工单号#行号,剩下的信息不变」)。
  // 「重　　量」用全角空格对齐(与样张「数　　量」同一写法)。
  const rowsOf = (l) => ([
    ['混料编号', l.混料单号],
    ['工 单 号', l.工单号 ? (l.工单行号 > 0 ? `${l.工单号}#${l.工单行号}` : l.工单号) : l.订单编号],
    ['物料编码', l.物料编码],
    ['物料规格', l.物料规格],
    ['重　　量', l.重量 > 0 ? `${fmtWeight(l.重量)} ${l.计量单位 || ''}`.trim() : ''],
    ['批　　次', l.批次],
    ['生产日期', l.生产日期],
  ])

  const html = list.map((l, i) => {
    const rows = rowsOf(l)
      .map(([k, v]) => {
        const val = String(v ?? '').trim()
        return '      <div class="row"><span class="k">' + esc(k) + ':</span>'
          + '<span class="v' + (val ? '' : ' empty') + '">' + esc(val) + '</span></div>'
      })
      .join('')
    const qr = String(l.二维码图 || '')
    // 最后一张打个标记:分页规则靠 `.lbl:not(:last-child)` 判定,这里只是给探针/单测一个稳定钩子
    const last = i === list.length - 1 ? ' is-last' : ''
    return ''
      + '<div class="lbl' + last + '">'
      + '  <div class="rows">\n' + rows + '\n  </div>'
      + '  <div class="qr">' + (qr ? '<img src="' + esc(qr) + '" alt="qr">' : '<span class="none"></span>') + '</div>'
      + '</div>'
  })

  return '<style>' + style + '</style>' + (html.length ? html.join('') : '<div class="lbl"></div>')
}
