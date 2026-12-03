/**
 * semiLabel.js — 「手机扫码 · 半成品打印」的**纯逻辑**(2026-12-05)
 *
 * 【用户口径】
 *   「半成品打印:就是在混料提交后,要根据混料单据号保存,就跳转到半成品打印对应单据的界面。
 *    也可以后面进入到半成品打未印单据进行,进入对应单据,进行称重后打印。」
 *
 * 【本文件只放不碰网络的规则】(取数/请求在页面里,打印通道在 core/panel/printChannel)
 *   · {@link qrTextOf}     标签二维码内容 = `存货编码|批次号`(与现役半成品条码同构,半成品领料扫得动)
 *   · {@link buildLabel}   一件半成品 → 一张标签的数据(印刷文案全在这一处,页面只负责排 DOM)
 *   · {@link semiLabelHtml} 一张/多张标签的打印 HTML(热敏标签纸 70×45mm,一件一页)
 *   · {@link pieceSummary} 件数 / 件重合计 / 未打印件数(单据页抬头与"还要打几张"用)
 *
 * 【为什么一件一页】标签是**贴在货上**的,不是单据:一张纸只能有一个码一个重量。
 *   多件时用 `page-break-after` 拆页,打印机按纸走(热敏标签机天然就是"出一页=出一张")。
 */

/** 纸面标题(标签上的大标题) */
export const LABEL_TITLE = '半成品标签'

/** 标签纸尺寸(mm):与现场热敏标签纸一致(70×45,两行信息 + 一个码) */
export const LABEL_SIZE = Object.freeze({ w: 70, h: 45 })

/**
 * 标签二维码内容 = `存货编码|批次号`。
 *
 * ⚠ 码制**必须与现役半成品条码同构**(business/scanPick.parseBarcode 的第 ② 种形态):
 * 多一段会被扫码端判成 `too-many` 拒掉,少一段又对不上批号。批次为空时只给编码一段。
 *
 * @param {string} code 存货编码
 * @param {string} batch 批次号(可空)
 * @returns {string} 例 'YJ-CB-001|SX-20261205' / 'YJ-CB-001'
 */
export function qrTextOf(code, batch) {
  const c = String(code ?? '').trim()
  const b = String(batch ?? '').trim()
  if (!c) return ''
  return b ? `${c}|${b}` : c
}

/** 重量文案:去掉无意义尾随 0(保留 3 位小数,现场按克/千克读数都能看) */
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

/**
 * 一件半成品 → 一张标签的数据。
 *
 * @param {object} piece 件行({行id, 序号, 重量, 二维码内容})
 * @param {object} doc 单据抬头({混料单号, 工单号, 工单行号, 产品编码, 产品名称, 规格型号, 计量单位, 批次号})
 * @param {{qrImage?:string, at?:string}} [opt] qrImage = 二维码 dataURL(页面用 qrcode 生成);
 *        at = 打印时间文案(默认空,由页面传)
 * @returns {object} 标签(键名中文 —— 与全项目数据键一致,ADR-0001)
 */
export function buildLabel(piece, doc, opt = {}) {
  const d = doc || {}
  const p = piece || {}
  const code = String(d.产品编码 ?? '').trim()
  const batch = String(d.批次号 ?? '').trim()
  return {
    标题: LABEL_TITLE,
    序号: Number(p.序号) || 0,
    产品编码: code,
    产品名称: String(d.产品名称 ?? '').trim(),
    规格型号: String(d.规格型号 ?? '').trim(),
    计量单位: String(d.计量单位 ?? '').trim(),
    批次号: batch,
    重量: Number(p.重量) || 0,
    工单号: String(d.工单号 ?? '').trim(),
    工单行号: Number(d.工单行号) || 0,
    混料单号: String(d.混料单号 ?? d.单据编号 ?? '').trim(),
    打印时间: String(opt.at ?? '').trim(),
    二维码内容: String(p.二维码内容 ?? '').trim() || qrTextOf(code, batch),
    二维码图: String(opt.qrImage ?? ''),
  }
}

/** HTML 转义(标签上的名称/批次都来自现场数据,不加转义会被 `<` 这类字符打断排版) */
function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 一张/多张半成品标签的打印 HTML(每张一页,`@page` 就是标签纸尺寸)。
 *
 * @param {Array<object>} labels {@link buildLabel} 的结果数组
 * @param {{w?:number,h?:number}} [size] 覆盖纸型(mm)
 * @returns {string} 可直接交给 printInPage 的 HTML
 */
export function semiLabelHtml(labels, size = {}) {
  const list = (Array.isArray(labels) ? labels : []).filter((l) => l && (l.产品编码 || l.产品名称))
  const w = Number(size.w) > 0 ? Number(size.w) : LABEL_SIZE.w
  const h = Number(size.h) > 0 ? Number(size.h) : LABEL_SIZE.h
  const style = ''
    + `@page{size:${w}mm ${h}mm;margin:0}`
    + '*{box-sizing:border-box}'
    + 'body{margin:0;font-family:"Microsoft YaHei","PingFang SC",Arial,sans-serif;color:#000}'
    + `.lbl{width:${w}mm;height:${h}mm;padding:1.6mm 2mm;page-break-after:always;break-after:page;`
    + 'display:flex;flex-direction:column;gap:0.6mm;overflow:hidden}'
    + `.lbl:last-child{page-break-after:auto;break-after:auto}`
    + '.hd{display:flex;align-items:baseline;justify-content:space-between;'
    + 'border-bottom:0.3mm solid #000;padding-bottom:0.4mm}'
    + '.hd b{font-size:3.6mm;letter-spacing:0.4mm}'
    + '.hd span{font-size:2.4mm;color:#333}'
    + '.body{display:flex;gap:1.6mm;flex:1;min-height:0}'
    + '.kv{flex:1;min-width:0;display:flex;flex-direction:column;gap:0.3mm}'
    + '.kv i{font-style:normal;font-size:2.3mm;color:#444;flex:none;width:11mm}'
    + '.kv .r{display:flex;align-items:baseline;gap:1mm}'
    + '.kv .r b{font-size:2.7mm;font-weight:600;word-break:break-all;line-height:1.25}'
    + '.wt{display:flex;align-items:baseline;gap:1mm;margin-top:0.3mm}'
    + '.wt b{font-size:6.2mm;font-weight:700;font-variant-numeric:tabular-nums;line-height:1}'
    + '.wt i{font-style:normal;font-size:2.6mm}'
    + '.qr{flex:none;width:1.55cm;display:flex;flex-direction:column;align-items:center;gap:0.4mm}'
    + '.qr img{width:15mm;height:15mm;display:block}'
    + '.qr span{font-size:1.9mm;color:#333;text-align:center;word-break:break-all;line-height:1.1}'
    + '.ft{font-size:2.1mm;color:#333;display:flex;justify-content:space-between;gap:1mm}'
    + '.ft b{font-weight:500}';

  const rows = list.map((l) => {
    const qr = String(l.二维码图 || '');
    const wo = String(l.工单号 || '') + (Number(l.工单行号) > 0 ? '#' + l.工单行号 : '');
    return ''
      + '<div class="lbl">'
      + '  <div class="hd"><b>' + esc(l.标题 || LABEL_TITLE) + '</b>'
      + '    <span>' + (Number(l.序号) > 0 ? '第 ' + esc(l.序号) + ' 件' : '') + '</span></div>'
      + '  <div class="body">'
      + '    <div class="kv">'
      + '      <div class="r"><i>产品</i><b>' + esc(l.产品名称 || l.产品编码) + '</b></div>'
      + '      <div class="r"><i>编码</i><b>' + esc(l.产品编码) + '</b></div>'
      + (l.规格型号 ? '      <div class="r"><i>规格</i><b>' + esc(l.规格型号) + '</b></div>' : '')
      + '      <div class="r"><i>批次</i><b>' + esc(l.批次号 || '—') + '</b></div>'
      + '      <div class="wt"><i>重量</i><b>' + esc(fmtWeight(l.重量)) + '</b><i>' + esc(l.计量单位 || 'kg') + '</i></div>'
      + '    </div>'
      + '    <div class="qr">'
      + (qr ? '      <img src="' + esc(qr) + '" alt="qr">' : '')
      + '      <span>' + esc(l.二维码内容) + '</span>'
      + '    </div>'
      + '  </div>'
      + '  <div class="ft"><span>混料单 <b>' + esc(l.混料单号 || '—') + '</b></span>'
      + '    <span>工单 <b>' + esc(wo || '—') + '</b></span>'
      + (l.打印时间 ? '    <span>' + esc(l.打印时间) + '</span>' : '')
      + '  </div>'
      + '</div>';
  });

  return '<style>' + style + '</style>' + (rows.length ? rows.join('') : '<div class="lbl"></div>');
}
