/**
 * woBomSheet.js — 工单物料表(组装 / 混料)的纸面与纯逻辑(2026-12-11)
 *
 * 【方案】`docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md`
 * 【契约】`docs/development/工单物料表扫码与打印-20261211.md` §二
 *
 * 三件事,一处实现、两端共用(电脑端 `views/modules/plan/WoBomSheet.vue` /
 * 手机端 `views/mobile/MobileWoBomSheet.vue` / 打印代理 `print-agent.ps1` 的
 * `Send-TableSheetToPrinter`):
 *   ① 打印类型常量(站点订阅键,必须与后端 `PrintStationController.PRINT_TYPES` 逐字一致);
 *   ② {@link sheetHtml} —— 把服务端下发的 `纸面` + `明细` 渲染成 A4 纵向纸面(每页重复单据身份与明细表头);
 *   ③ {@link semiChoices} / {@link colPercents} / {@link stationMessage} 等纯逻辑。
 *
 * 🔴 **不要在页面里自己取数/换算/四舍五入**:列定义、抬头、每一行的值全部由服务端
 * `WoBomSheetService` 拼好后下发(值一律字符串)⇒ 手机、电脑、打印代理三处画出来的字**一模一样**。
 * 本模块只负责"排版",不负责"算数"。
 *
 * ⚠ **本文件不 import `@/i18n`**:它要被 `node --test` 直接跑(纯逻辑 + 纸面 HTML),而测试环境
 * 没有 vite 的 `@` 别名。显示层翻译由调用方以 `t` 参数注入(页面传 `tt`);
 * 不传就原样中文 = 源语言,与后端下发的 `纸面` 文案一致,不会缺字。
 */

/** 清单类型(数据键,永远中文 —— ADR-0001;不许翻成 assembly/mix) */
export const KIND_ASM = '组装'
export const KIND_MIX = '混料'

/**
 * 打印类型 = 站点订阅键(「自动打印」页按类型勾选:哪台电脑出组装表、哪台出混料表)。
 * ⚠ 必须与后端 `PrintStationController.PRINT_TYPES` 的键逐字一致,否则任务派不出去。
 */
export const PRINT_TYPE_ASM = 'WO_ASM_BOM_SHEET'
export const PRINT_TYPE_MIX = 'WO_MIX_BOM_SHEET'

/** 显示层翻译器:默认**恒等**(= 中文原文,即源语言) */
function tr(t, s) {
  return typeof t === 'function' ? t(s) : String(s == null ? '' : s)
}

/**
 * 清单类型 → 站点订阅键。
 *
 * 服务端最终按 `清单类型` 自己定(见 `WoBomSheetController.print`),这里给前端/文档一个**同源映射**:
 * 要按类型显隐、要显示"这张纸发到哪台电脑"时用它,不要各写一份字符串。
 */
export function printTypeOf(kind) {
  return String(kind || '') === KIND_MIX ? PRINT_TYPE_MIX : PRINT_TYPE_ASM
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
 * 纸面 CSS。A4 纵向,与采购单据那套「线 1.2px 纯黑 + 背景强制打印」同口径
 * (`docs/development/打印加固与多打印机适配-20261209.md`):低 dpi 针式机上细灰线会打成虚线。
 *
 * 续页:`thead` 里第一行是**单据身份行**(工单号 #行号 · 产品/清单),
 * 浏览器打印时 `thead` 每页自动重复 ⇒ **每一页**都自带身份 + 明细表头(方案 §2
 * 「续页重复工单身份和明细表头」);打印代理 `Send-TableSheetToPrinter` 也每页先画这一行,两端一致。
 */
const SHEET_CSS = '<style>'
  + '@page{size:A4 portrait;margin:10mm}'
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
  + 'table.wbs-tb tr{break-inside:avoid;page-break-inside:avoid}'
  + 'table.wbs-tb thead{display:table-header-group}'
  + 'table.wbs-tb tr.wbs-cap td{border:0;border-bottom:1.2px solid #000;padding:0 2px 3px;font-size:11px}'
  + 'table.wbs-tb tr.wbs-cap .wbs-cap-row{display:flex;justify-content:space-between;gap:12px}'
  + 'table.wbs-tb tr.wbs-cap .r{text-align:right}'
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
  const cols = Array.isArray(s['列']) ? s['列'] : []
  const head = Array.isArray(s['抬头']) ? s['抬头'] : []
  const cont = s['续页'] && typeof s['续页'] === 'object' ? s['续页'] : {}
  // 标题是**纸面名**(系统文案,可以翻);服务端那份中文同时给打印代理用(纸质单据保持中文)
  const title = tr(t, String(s['标题'] || '物料表'))
  const list = (Array.isArray(rows) ? rows : []).filter((r) => !rowIsBlank(r, cols))
  const pct = colPercents(cols)

  const headHtml = head.length
    ? '<div class="wbs-head">' + head.map((h) => {
      const label = tr(t, String(h?.['标签'] || ''))
      const raw = String(h?.['值'] == null ? '' : h['值'])
      // 只翻"系统生成的标签型取值"(BOM 来源那格);业务事实(单号/品名/规格/数量)原样
      const val = SYSTEM_LABELS.has(raw) ? tr(t, raw) : raw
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
  // 而第一行是 colspan=8 的身份行 ⇒ 不写 colgroup 时浏览器会把这个跨列表格算窄,
  // 身份行右段就停不到纸边(实测差约 10%,两端对不齐)。colgroup 后 8 列 = 满宽。
  const colHtml = cols.length
    ? '<colgroup>' + pct.map((p) => `<col style="width:${p}%">`).join('') + '</colgroup>'
    : ''
  const bodyHtml = list.length
    ? list.map((r) => '<tr>' + cols.map((c) => {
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

  if (opts && opts.preview) return PREVIEW_CSS + '<div class="wbs-wrap">' + inner + '</div>'
  return SHEET_CSS + inner
}

/**
 * 入队结果 → 一句给现场看的话(方案 §4「已入队显示「已发送」…无可用站点时提示可到电脑端出纸」)。
 *
 * @param {{queued?:boolean, online?:boolean, message?:string, cached?:number}} r `/print` 的返回
 * @param {Function} [t] 显示层翻译器(页面传 `tt`)
 * @returns {{ok:boolean, text:string}}
 */
export function stationMessage(r, t) {
  const res = r || {}
  if (res.queued) {
    const cached = Number(res.cached) || 0
    return {
      ok: true,
      text: cached > 0
        ? tr(t, '已排队,打印电脑恢复后补打')
        : (String(res.message || '') || tr(t, '已发送')),
    }
  }
  // 方案 §4「无可用站点时提示可到电脑端出纸」:服务端给的是"为什么没站点"(该去自动打印页勾类型),
  // 这里再补一句现场马上能做的替代路径 —— 电脑端「工单物料表」是本机打印。
  const why = String(res.message || '') || tr(t, '没有可用的打印电脑')
  const tail = why.includes('电脑端') ? '' : ';' + tr(t, '也可到电脑端「工单物料表」出纸')
  return { ok: false, text: why + tail }
}
