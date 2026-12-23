import { parseWorkOrderCode } from './scanCode.js'
import { COMPANY_CODE } from '../core/panel/companyCode.js'
import { paperCss } from '../core/panel/printProfile.js'
import { productCardQrText } from './print-formats.js'
import QRCode from 'qrcode'
import svgRenderer from 'qrcode/lib/renderer/svg-tag.js'

// 电脑端与手机端使用同一份物料表纸面。
export const KIND_ASM = '组装'
export const KIND_MIX = '混料'

// 工单用料只有物料编码。排产批次和需求量都不能当作物料批号、每箱数量写进商品码。
// 同步生成矢量图，预览和纸面无须等异步回调，换单时也不会串码。
export function materialQrImage(code) {
  const 编码 = String(code ?? '').trim()
  if (!编码) return ''
  const qr = QRCode.create(productCardQrText({ 编码 }), { errorCorrectionLevel: 'M' })
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgRenderer.render(qr, { margin: 4 }))
}

/** 显示层翻译器:默认**恒等**(= 中文原文,即源语言) */
function tr(t, s) {
  return typeof t === 'function' ? t(s) : String(s == null ? '' : s)
}

/**
 * 混料表的半成品候选。
 *
 * @param {Object} preview `/preview` 的返回
 * @returns {Array<{编码:string,名称:string,规格:string,单件用量:number}>}
 */
export function semiChoices(preview) {
  const list = preview && Array.isArray(preview['半成品可选']) ? preview['半成品可选'] : []
  return list
    .map((s) => ({
      子件行id: String(s?.子件行id ?? ''),
      行序: s?.行序,
      编码: String(s?.['编码'] || '').trim(),
      名称: String(s?.['名称'] || '').trim(),
      规格: String(s?.['规格'] || '').trim(),
      单件用量: Number(s?.['单件用量']) || 0,
    }))
    .filter((s) => !!s.编码)
}

/** 一行明细是否是"空行"(全空的行不画 —— 后端不该下发,兜一层防脏数据) */
function rowIsBlank(row, cols) {
  if (!row) return true
  return cols.every((c) => String(row?.[c?.['键']] == null ? '' : row[c['键']]).trim() === '')
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 列宽:后端给的是**相对权重**,这里折成百分比(最后一列吃余数,保证正好铺满 100%)。
 * @param {Array<Object>} cols 列定义
 * @returns {number[]} 每列百分比(两位小数)
 */
export function colPercents(cols) {
  const list = Array.isArray(cols) ? cols : []
  const weights = list.map((c) => {
    const w = Number(c?.['宽'])
    return Number.isFinite(w) && w > 0 ? w : 10
  })
  const total = weights.reduce((a, b) => a + b, 0) || 1
  const out = []
  let used = 0
  weights.forEach((w, i) => {
    if (i === weights.length - 1) {
      out.push(Math.round((100 - used) * 100) / 100)
    } else {
      const p = Math.round((w / total) * 10000) / 100
      out.push(p)
      used += p
    }
  })
  return out
}

/** 对齐类名:center / right / 其它=左 */
function alignCls(align) {
  const a = String(align || '').toLowerCase()
  if (a === 'center' || a === 'c') return 'c'
  if (a === 'right' || a === 'r') return 'r'
  return ''
}

/**
 * 纸面 CSS。与采购单据那套「线 1.2px 纯黑 + 背景强制打印」同口径
 * (`docs/development/打印加固与多打印机适配-20261209.md`):低 dpi 针式机上细灰线会打成虚线。
 *
 * 续页:`thead` 里第一行是**单据身份行**(工单号 #行号 · 产品/清单),
 * 浏览器打印时 `thead` 每页自动重复 ⇒ **每一页**都自带身份 + 明细表头(方案 §2
 * 「续页重复工单身份和明细表头」)。
 */
const SHEET_CSS = '<style>'
  + '.wbs{color:#000;font-family:"Microsoft YaHei","微软雅黑",SimSun,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
  + '.wbs-t{font-size:19px;font-weight:700;text-align:center;letter-spacing:6px;margin:0 0 10px}'
  + '.wbs-head{display:grid;grid-template-columns:1fr 1fr;gap:3px 18px;font-size:12px;margin:0 0 8px}'
  + '.wbs-head .f{display:flex;gap:6px;min-width:0}'
  + '.wbs-head .lb{color:#000;white-space:nowrap}'
  + '.wbs-head .vl{font-weight:600;word-break:break-all;min-width:0}'
  + 'table.wbs-tb{width:100%;border-collapse:collapse;table-layout:fixed}'
  + 'table.wbs-tb th,table.wbs-tb td{border:1.2px solid #000;padding:4px 5px;font-size:11.5px;'
  + 'word-break:break-all;vertical-align:middle}'
  + 'table.wbs-tb th{font-size:11.5px;font-weight:700;text-align:center}'
  + 'table.wbs-tb td.c{text-align:center}table.wbs-tb td.r{text-align:right}'
  + 'table.wbs-tb td.wbs-qr{padding:2px}table.wbs-tb .wbs-qr img{display:block;width:17mm;max-width:100%;height:auto;margin:auto}'
  + 'table.wbs-tb tr{break-inside:avoid;page-break-inside:avoid}'
  + 'table.wbs-tb thead{display:table-header-group}'
  + 'table.wbs-tb tr.wbs-cap td{border:0;border-bottom:1.2px solid #000;padding:0 2px 3px;font-size:11px}'
  + 'table.wbs-tb tr.wbs-cap .wbs-cap-row{display:flex;justify-content:space-between;gap:12px}'
  + 'table.wbs-tb tr.wbs-cap .r{text-align:right}'
  // 折叠边框会跨出表格边缘，给 Chromium 打印时的纸面取整留出空间。
  + '@media print{.wbs{padding:0 1px}}'
  + '@media print and (max-width:700px){.wbs-head{grid-template-columns:1fr;gap:2px}}'
  + '</style>'

/** 屏幕预览用的一层壳(白纸 + 细边 + 可横向滚动;不影响打印样式) */
const PREVIEW_CSS = '<style>'
  + '.wbs-wrap{background:#fff;border:1px solid #dcdfe6;border-radius:4px;padding:10mm 8mm;overflow:auto}'
  + '.wbs-wrap .wbs{min-width:640px}'
  + '</style>'

/**
 * 抬头里**系统生成的标签型取值**(不是业务事实数据,可以翻)。
 * 例如 BOM 来源那一格的值只有两种:"标准组装物料清单" / "临时工单用料"。
 * ⚠ 别把客户名 / 产品名称 / 规格这类业务事实放进来 —— 那些永远原样(ADR-0001)。
 */
const SYSTEM_LABELS = new Set(['标准组装物料清单', '临时工单用料', '（无明细）'])

/**
 * 纸面 HTML(打印与预览共用一份)。
 *
 * @param {Object} sheet 服务端下发的 `纸面`(`{标题, 抬头[], 续页{左,右}, 列[]}`)
 * @param {Array<Object>} rows 服务端下发的 `明细`(值均为字符串)
 * @param {{preview?:boolean, t?:Function}} [opts] preview=true = 套一层屏幕预览壳(不出 @page);
 *        `t` = 显示层翻译器(页面传 `tt`;不传则原样中文)
 * @returns {string} 可直接塞进 `printInPage(title, html)` / `v-html` 的 HTML
 */
export function sheetHtml(sheet, rows, opts = {}) {
  const s = sheet || {}
  const t = typeof opts?.t === 'function' ? opts.t : null
  // 保留原始八列数据契约，二维码只在展示和打印时插入到编码旁。
  const cols = Array.isArray(s['列']) ? [...s['列']] : []
  const codeIndex = cols.findIndex(c => c?.键 === '子件编码' || c?.键 === '物料编号')
  const codeKey = cols[codeIndex]?.键
  const qrCol = { 标题: '二维码', 宽: 10 }
  const images = new Map()
  const head = Array.isArray(s['抬头']) ? s['抬头'] : []
  const cont = s['续页'] && typeof s['续页'] === 'object' ? s['续页'] : {}
  // 标题是**纸面名**(系统文案,可以翻)
  const title = tr(t, String(s['标题'] || '物料表'))
  const list = (Array.isArray(rows) ? rows : []).filter((r) => !rowIsBlank(r, cols))
  if (codeKey) cols.splice(codeIndex, 0, qrCol)
  const pct = colPercents(cols)

  const headHtml = head.length
    ? '<div class="wbs-head">' + head.map((h) => {
      const label = tr(t, String(h?.['标签'] || ''))
      const raw = String(h?.['值'] == null ? '' : h['值'])
      // 只翻"系统生成的标签型取值"(BOM 来源那格);业务事实(单号/品名/规格/数量)原样
      const val = h?.标签 === 'BOM来源' && SYSTEM_LABELS.has(raw) ? tr(t, raw) : raw
      return `<div class="f"><span class="lb">${esc(label)}：</span><span class="vl">${esc(val)}</span></div>`
    }).join('') + '</div>'
    : ''

  // 单据身份行(每页重复):左 = 工单号 #行号,右 = 产品 / 清单单号。
  // 用 flex + space-between 而不是 float:right —— float 在 table-layout:fixed 的 colspan 格里
  // 会停在内容盒右缘(实测 80 行样张右段离纸边还有 10%),两端(浏览器 / 打印代理)就对不齐了。
  const capLeft = String(cont['左'] || '')
  const capRight = String(cont['右'] || '')
  const capHtml = (capLeft || capRight)
    ? `<tr class="wbs-cap"><td colspan="${Math.max(1, cols.length)}">`
      + `<div class="wbs-cap-row"><span>${esc(capLeft)}</span><span class="r">${esc(capRight)}</span></div>`
      + '</td></tr>'
    : ''

  const thHtml = cols.length
    ? '<tr>' + cols.map((c, i) => `<th style="width:${pct[i]}%">${esc(tr(t, String(c?.['标题'] || '')))}</th>`).join('') + '</tr>'
    : ''
  // 列宽用 <colgroup> 一次钉死:`table-layout:fixed` 下"列宽只来自第一行",
  // 而第一行是跨列的身份行 ⇒ 不写 colgroup 时浏览器会把这个跨列表格算窄。
  const colHtml = cols.length
    ? '<colgroup>' + pct.map((p) => `<col style="width:${p}%">`).join('') + '</colgroup>'
    : ''
  const bodyHtml = list.length
    ? list.map((r) => '<tr>' + cols.map((c) => {
      if (c === qrCol) {
        const code = String(r[codeKey] ?? '').trim()
        if (!code) return '<td></td>'
        if (!images.has(code)) images.set(code, materialQrImage(code))
        return `<td class="wbs-qr"><img alt="${esc(code)}" src="${images.get(code)}"></td>`
      }
      const key = String(c?.['键'] || '')
      const raw = r?.[key]
      return `<td class="${alignCls(c?.['对齐'])}">${esc(raw == null ? '' : raw)}</td>`
    }).join('') + '</tr>').join('')
    : `<tr><td class="c" colspan="${Math.max(1, cols.length)}">${esc(tr(t, '（无明细）'))}</td></tr>`

  const inner = '<div class="wbs">'
    + `<div class="wbs-t">${esc(title)}</div>`
    + headHtml
    + '<table class="wbs-tb">' + colHtml + '<thead>' + capHtml + thHtml + '</thead><tbody>' + bodyHtml + '</tbody></table>'
    + '</div>'

  if (opts && opts.preview) return SHEET_CSS + PREVIEW_CSS + '<div class="wbs-wrap">' + inner + '</div>'
  // 组装表横打，为子件规格和计量单位留足宽度。与车间代理一样只看原始列键。
  const paper = codeKey === '子件编码' ? 'A4L' : 'A4'
  return `<style>${paperCss(paper)}</style>` + SHEET_CSS + inner
}

// 工单码带行时不回退到全单；手输单号则保留当前整单选行流程。
export function resolveWoBomLookup(raw) {
  const orderNo = String(raw ?? '').trim()
  if (!orderNo) return { error: '请输入工单号' }
  if (!orderNo.includes('@')) return { params: { orderNo } }
  const [company, order, line] = orderNo.split('@').map(part => part.trim())
  const q = parseWorkOrderCode(orderNo)
  // 通用解析器会跳过空段，也兼容无公司前缀的旧码。派单时不可把错位字段当作行号。
  if (company !== COMPANY_CODE || !order || !line || !q.ok || q.wo !== order ||
      !Number.isSafeInteger(q.line) || q.line < 1 || q.line > 2147483647) {
    return { error: '这个不是工单码（工单码格式：公司代码@工单号@行号）' }
  }
  return { params: { orderNo: q.wo, lineNo: q.line } }
}

// 排队成功不代表纸已经打出来。
export function woBomStationFeedback(result, t) {
  if (result?.queued === true) {
    return {
      ok: true,
      text: tr(t, Number(result.cached) > 0
        ? '已排队，打印电脑恢复连接后出纸'
        : '已发送到车间打印电脑'),
    }
  }
  const detail = String(result?.message || '').trim()
  const fallback = tr(t, '未能发送到车间打印电脑，可在电脑端打印')
  return { ok: false, text: detail ? detail + '。' + fallback : fallback }
}
