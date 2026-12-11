/**
 * selfmadeLabel.js — 自制料「标识卡」的纯逻辑(2026-12-10)
 *
 * 【用户口径 2026-12-10】
 *   「当前自制物料的二维码得一个标识卡，实现物料编码：，物料批次：，物料重量：，
 *     还有二维码在旁边」
 *   ⇒ 二维码不再裸印:配一张标识卡,卡面三行 = 物料编码 / 物料批次 / 物料重量,
 *     二维码在**右侧**(与三行并排),一单一卡。
 *
 * 【2026-12-11 追加】用户口径:「在这个物料重量这里增加对应的单位kg」⇒ 卡面第三行印成
 *   `物料重量：175 kg`(`labelRows` 里统一补单位,预览与出纸同一份);**二维码第三段仍是纯数字**。
 *
 * 【卡面三行怎么取(录入页只有 材料名 / 主批次 / 各子批次数量 三样东西)】
 *   物料编码 ← 材料名(现场常直接填物料编码,如 `BK1-D/10`、`Y-S-Z`,见
 *              `docs/development/自制物料检验与入库-20261204.md` §1 第 9 条);
 *   物料批次 ← 主批次;
 *   物料重量 ← 总数量(本单所有子批次「数量」之和,与二维码第三段**同一个数**)。
 *
 * 【二维码内容不动】(2026-12-09 用户口径:`材料名#主批次#总数量`,仓库扫码按段解析)
 *   本文件只负责"把码放进一张卡里",码的内容仍由 `selfmadeQty.selfmadeQrText` 唯一决定 ——
 *   改卡面/改版式不会把仓库扫的码改掉。
 *
 * ⚠ 录入页与查询页共用本文件:卡面三行与出纸版式只在这里定义一次,两个页面不会各写一套漂移
 *   (守卫见 `business/selfmadeLabel.test.js`)。
 */
import { fmtQty, selfmadeQrText } from './selfmadeQty.js'

/** 纸面大标题(不印在纸上,只作打印任务名/另存 PDF 的文件名) */
export const LABEL_TITLE = '自制料标识卡'

/**
 * 标签纸尺寸(mm)：**75 宽 × 100 长(走纸方向)**，竖版。
 *
 * 用户口径(2026-12-10)：「这个标识卡也要为 75*100 的」—— 现场标签纸是
 * 「三防热敏纸 75*100*250」，卷筒标签的写法是 **宽 × 长(走纸方向) × 每卷张数**：
 * 75 = 横向可印宽度，100 = 沿走纸方向的高度(长度)。与本系统既有的商品/采购入库单
 * 「标识卡」同一张纸(`print-formats.printProductCards` 写的就是 `@page{size:75mm 100mm}`)。
 *
 * 75mm 宽放不下「三行 + 二维码并排」还不缩字号 ⇒ 卡面改成：**三行在上、二维码在右下**
 * （与商品标识卡/半成品标识卡同一习惯），字号与二维码都留得够大。换纸只改这一行。
 */
export const LABEL_SIZE = Object.freeze({ w: 75, h: 100 })

/** 卡面三行(顺序 = 用户口径的顺序,值不带冒号;冒号由渲染层加) */
export const LABEL_ROW_KEYS = Object.freeze(['物料编码', '物料批次', '物料重量'])

/**
 * 物料重量的单位(2026-12-11 用户口径:「在这个物料重量这里增加对应的单位kg」)。
 *
 * <p>自制料的「数量」本来就按 kg 记(见 `docs/development/自制物料检验与入库-20261204.md`
 * §6 第 6 条:入库单 `计量单位 = kg`),所以卡面上直接跟固定单位,不再读档案单位(录入页根本没有单位格)。
 * 以后若某类自制料不是 kg,再改成从行数据取单位,这一行就是唯一的开关。</p>
 */
export const LABEL_WEIGHT_UNIT = 'kg'

/**
 * 重量 **显示文案** = 数值 + 单位(`175 kg`)。
 *
 * <p>⚠ 只管显示,**不参与二维码**:码内容仍是 `材料名#主批次#总数量`(第三段必须是纯数字,
 * 仓库扫码按段解析、`business/scanPick.js#parseBarcode` 用 `Number()` 取数,带上 `kg` 会解析失败)。</p>
 *
 * <p>空值保持空(没称过的单不能印成 `kg` / `0 kg`,现场会以为称过);
 * 已经手带单位(`90kg` / `90 公斤`)的不再重复补,免得卡面出现 `90kg kg`。</p>
 */
export function weightWithUnit(v) {
  const s = String(v ?? '').trim()
  if (!s) return ''
  if (/(?:kg|公斤|千克)$/i.test(s)) return s
  return s + ' ' + LABEL_WEIGHT_UNIT
}

/** 取第一个非空值(录入页的键与查询页的键不同名,统一在这里兼容) */
function pick(...vals) {
  for (const v of vals) {
    if (v !== null && v !== undefined && String(v).trim() !== '') return String(v).trim()
  }
  return ''
}

/** 重量文案:空(NaN/空串/没填)保持空 —— 没填过的子批次不能印成 0 */
function weightText(v) {
  if (v === null || v === undefined || String(v).trim() === '') return ''
  const n = Number(String(v).replace(/,/g, '').trim())
  return Number.isFinite(n) ? fmtQty(n) : ''
}

/**
 * 一张标识卡的数据(键名中文 —— 与全项目数据键一致,ADR-0001)。
 *
 * <p>入参两种写法都收:
 * <pre>
 *   ① 录入页 / 查询页的行:{ 材料名, 主批次, 总数量, 单据编号? }   ← 现场数据的原始键
 *   ② 已经映射好的卡:{ 物料编码, 物料批次, 物料重量 }              ← 打补打 / 单测用
 * </pre>
 *
 * @param {object} src 见上
 * @returns {{标题:string,物料编码:string,物料批次:string,物料重量:string,二维码内容:string,二维码图:string}}
 *          ⚠ `物料重量` 是**纯数字**(二维码第三段要用它),`kg` 由 {@link labelRows} 显示时补。
 */
export function selfmadeLabelOf(src) {
  const s = src || {}
  const code = pick(s.物料编码, s.材料名)
  const batch = pick(s.物料批次, s.主批次)
  // 重量:显式给了 物料重量 就用它,否则用整单 总数量(查询接口回的就是这个数)
  const weight = weightText(s.物料重量 !== undefined && String(s.物料重量 ?? '').trim() !== '' ? s.物料重量 : s.总数量)
  return {
    标题: LABEL_TITLE,
    物料编码: code,
    物料批次: batch,
    物料重量: weight,
    二维码内容: pick(s.二维码内容) || selfmadeQrText(code, batch, weight),
    二维码图: String(s.二维码图 ?? ''),
  }
}

/**
 * 卡面三行(值空就留空,让人手工补;行本身不许消失 —— 少一行现场就不知道那格填什么)。
 *
 * <p>「物料重量」这一行**带单位**(`175 kg`,见 {@link weightWithUnit}):预览页/查询页弹窗/出纸
 * 都读这一个函数,所以三处一次改齐,不会出现"屏幕有 kg、纸上没有"。</p>
 */
export function labelRows(label) {
  const l = label || {}
  return LABEL_ROW_KEYS.map((k) => [k, k === '物料重量' ? weightWithUnit(l[k]) : String(l[k] ?? '').trim()])
}

/** HTML 转义(编码/批次都来自现场数据,不转义会被 `<` 这类字符打断排版) */
function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 一张/多张标识卡的打印 HTML:细边框卡 + **上方三行「标签：值(带下划线)」+ 右下角二维码**。
 *
 * <p>纸型 75×100mm 竖版。75mm 宽排不下「三行 + 二维码并排」还保住字号 ⇒ 二维码放右下角
 *   (与商品标识卡/半成品标识卡同一习惯),三行文字在上、字号 4.4mm。
 *
 * <p>一张一页(`page-break-after` 只加在"后面还有卡"的那张上),热敏标签机「出一页 = 出一张」。
 *   分页/盒高的硬约定照抄半成品标签(`business/semiLabel.js`,2026-12-08「偶数页空页」的坑):
 *   ① 分页只加 `.lbl:not(:last-child)`,最后一张不分页(否则末尾必多一张白纸);
 *   ② 盒高按毫米写死,不许换成 `height:100%`(父级没有确定高度会被压扁);
 *   ③ `box-sizing:border-box` + `max-height` 兜底;`break-inside:avoid` 不许劈开。
 *   ⚠ 卡高再比纸高**少 0.4mm**(与 `print-formats.printProductCards` 同一个修法):
 *   75×100mm 这张纸上实测页高 377.953px、卡高 377.95px,只差 0.003px,真打印机按设备像素
 *   取整时会把一张卡判成跨页 ⇒ 每两张就多一张空白页。留 0.4mm 让卡底永远碰不到页边界。
 *
 * @param {Array<object>} labels {@link selfmadeLabelOf} 的结果数组(单张也传数组)
 * @param {{w?:number,h?:number}} [size] 覆盖纸型(mm)
 * @returns {string} 可直接交给 `printInPage` 的 HTML
 */
export function selfmadeLabelHtml(labels, size = {}) {
  const list = (Array.isArray(labels) ? labels : []).filter((l) => l && (l.物料编码 || l.物料批次))
  const w = Number(size.w) > 0 ? Number(size.w) : LABEL_SIZE.w
  const h = Number(size.h) > 0 ? Number(size.h) : LABEL_SIZE.h
  // 卡比纸矮 0.4mm(≈1.5px)的安全余量,见上面第 ③ 条
  const cardH = Math.round((h - 0.4) * 100) / 100
  const style = ''
    + `@page{size:${w}mm ${h}mm;margin:0}`
    + '*{box-sizing:border-box}'
    + 'html,body{margin:0;padding:0}'
    + 'body{font-family:"Microsoft YaHei","PingFang SC",Arial,sans-serif;color:#000}'
    // 整张贴纸:细边框 + 上下两段(上=三行文字、下=二维码靠右)
    + `.lbl{width:${w}mm;height:${cardH}mm;max-height:${cardH}mm;`
    + 'border:0.35mm solid #000;padding:6mm;overflow:hidden;'
    + 'break-inside:avoid;page-break-inside:avoid;'
    + 'display:flex;flex-direction:column;justify-content:space-between}'
    // 只在"后面还有卡"时分页;最后一张不分页(否则末尾必多一张白纸)
    + '.lbl:not(:last-child){break-after:page;page-break-after:always}'
    + '.rows{display:flex;flex-direction:column;gap:5mm}'
    // 一行 = 「物料编码：值」,值带下划线(与半成品标签/商品标识卡同一观感)
    + '.row{display:flex;align-items:flex-start;gap:1mm;font-size:4.4mm;line-height:1.2}'
    + '.row .k{flex:none;white-space:pre;letter-spacing:0.2mm}'
    + '.row .v{flex:1;min-width:0;padding:0 1mm 0.6mm;border-bottom:0.3mm solid #000;'
    + 'font-weight:600;word-break:break-all}'
    + '.row .v.empty{font-weight:400}'
    + '.qr{align-self:flex-end;width:30mm;height:30mm;display:flex;align-items:center;justify-content:center}'
    + '.qr img{width:30mm;height:30mm;display:block}'
    + '.qr .none{width:30mm;height:30mm;border:0.3mm dashed #999}'

  const html = list.map((l, i) => {
    const rows = labelRows(l)
      .map(([k, v]) => '      <div class="row"><span class="k">' + esc(k) + '：</span>'
        + '<span class="v' + (v ? '' : ' empty') + '">' + esc(v) + '</span></div>')
      .join('\n')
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
