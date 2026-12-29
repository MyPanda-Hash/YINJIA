/**
 * semiLabel.js — 「手机扫码 · 半成品打印」的**纯逻辑**(2026-12-05,同日第二轮按用户样张重做)
 *
 * 【用户口径 2026-12-05 第二轮】
 *   「半成品打印的标签长这样,不用供应商,数量改为重量。
 *    打印的二维码信息是物料编码+批次号+重量。」
 *   ⇒ 版式照样张:细边框 + 七行「标签:值(带下划线)」+ 右下角二维码;
 *     **去掉「供应商名称」**、**「数  量」改成「重  量」**;
 *     二维码内容 = `物料编码|批次号|重量`。
 *
 * 新袋码由服务端在重量后附加 |B复称流水号。首打和补打都原样使用保存的码，
 * 由半成品领料专用解析器和灌料接口核对。旧件缺码才使用下面的三段兜底。
 */

/** 纸面大标题(不印在纸上,只作打印任务名/文件名) */
export const LABEL_TITLE = '半成品标签'

/**
 * 标签纸尺寸(mm)。
 *
 * 旧称重和框标任务默认竖版，打印页面可改为横版。
 */
export const LABEL_SIZE = Object.freeze({ w: 75, h: 100 })

// 旧两段码的批号也可能是 B123，不能只判断末段。
export function isBagCode(raw) {
  const text = String(raw ?? '').trim()
  return text.length <= 120 && /^[^|\r\n]{1,60}\|[^|\r\n]{1,60}\|\d+(?:\.\d+)?\|B[1-9]\d*$/.test(text)
}

/**
 * 历史标签二维码内容 = `物料编码|批次号|重量`。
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
  const s = (Math.round(v * 10000) / 10000).toFixed(4)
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
 * 七行与用户样张逐行对应(去掉「供应商名称」那行):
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
  const qr = String(p.二维码内容 ?? '').trim() || qrTextOf(code, batch, weight)
  const count = Number(d.件数 || d.明细?.length)
  const bag = isBagCode(qr) && p.序号 > 0 && p.序号 <= count
    ? `${p.序号}/${count}` : ''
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
    袋号: bag,
    二维码内容: qr,
    二维码图: String(opt.qrImage ?? ''),
  }
}

// 复用打印代理已有的混料编号栏，避免增加第八行或要求工位升级。单号和批次数据保持原值。
export function labelMixNo(label) {
  return label.袋号 ? `${label.混料单号}  [${label.袋号}]` : label.混料单号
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
 * 一张/多张半成品标签的打印 HTML(照用户样张:细边框 + 七行带下划线的值 + 右下角二维码)。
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
  // 横版给右侧二维码留空，竖版给底部留空。盒高预留 0.4 mm 消化设备像素取整。
  const cardH = Math.round((h - 0.4) * 100) / 100
  const style = ''
    + `@page{size:${w}mm ${h}mm;margin:0}`
    + '.lbl,.lbl *{box-sizing:border-box}'
    + '.lbl{font-family:"Microsoft YaHei","PingFang SC",Arial,sans-serif;color:#000}'
    // 整张贴纸:细边框 + 内容自上而下排,二维码贴右下
    + `.lbl{position:relative;width:${w}mm;height:${cardH}mm;max-height:${cardH}mm;`
    + 'border:0.35mm solid #000;padding:4mm;overflow:hidden;'
    + 'break-inside:avoid;page-break-inside:avoid;'
    + 'display:flex;flex-direction:column}'
    // 只在"后面还有标签"时分页;最后一张不分页(否则末尾必多一张白纸)
    + '.lbl:not(:last-child){break-after:page;page-break-after:always}'
    + `.lbl .rows{display:flex;flex-direction:column;justify-content:space-between;height:${w > h ? '100%' : '65mm'};margin-right:${w > h ? 26 : 0}mm;gap:0.55mm}`
    // 一行 = 「标签:值」,标签 4 字宽(与样张「数  量」对齐感一致),值带下划线
    + '.lbl .row{display:flex;align-items:flex-end;gap:1mm;font-size:3.4mm;line-height:1.15}'
    + '.lbl .row .k{flex:none;width:17mm;white-space:pre}'
    + '.lbl .row .v{flex:1;min-width:0;padding:0 0.5mm 0.5mm;border-bottom:0.3mm solid #000;'
    + 'font-weight:600;word-break:break-all}'
    + '.lbl .row .v.empty{font-weight:400}.lbl .row .long{font-size:2.8mm}'
    + '.lbl .qr{position:absolute;right:4mm;bottom:4mm;display:flex;align-items:center;justify-content:center}'
    + '.lbl .qr img{width:23mm;height:23mm;display:block}'
    + '.lbl .qr .none{width:23mm;height:23mm;border:0.3mm dashed #999}';

  // 七行文案(2026-12-07 用户口径:「第一个是混料编号,第二个才是工单号#行号,剩下的信息不变」)。
  // 「重　　量」用全角空格对齐(与样张「数　　量」同一写法)。
  const rowsOf = (l) => ([
    ['混料编号', labelMixNo(l)],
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
          + '<span class="v' + (!val ? ' empty' : val.length > 24 ? ' long' : '') + '">' + esc(val) + '</span></div>'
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
