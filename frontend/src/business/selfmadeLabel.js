/** 自制料标识卡。纸宽是横跨纸卷的尺寸，纸高是单张标签沿走纸方向的长度。 */
import { printWeight, selfmadeQrText } from './selfmadeQty.js'

export const LABEL_SIZE = Object.freeze({ w: 75, h: 100 })
export const PORTRAIT_SIZE = LABEL_SIZE
// 横向只旋转原卡片。99.6 mm 长边按 70% 缩放，放入 75 mm 纸宽，左右各留 2.64 mm。
export const SELFMADE_ROTATION_SCALE = 0.7
export const LABEL_TITLE = '自制料标识卡'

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
 * <p>⚠ 只管显示,**不参与二维码**:码内容是 `材料名#主批次#本次重量`(第三段必须是纯数字,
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

/** 只使用本次打印填写的重量，不沿用历史总数量或上次的码。 */
export function selfmadeLabelOf(src) {
  const s = src || {}
  const code = pick(s.物料编码, s.材料名)
  const batch = pick(s.物料批次, s.主批次)
  const weight = printWeight(s.物料重量)
  return {
    标题: LABEL_TITLE,
    物料编码: code,
    物料批次: batch,
    物料重量: weight,
    二维码内容: selfmadeQrText(code, batch, weight),
  }
}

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

// 纸面、预览均保留长材料名和主批次的全部文字，不能挤走二维码。
export function compactSelfmadeLabel(label) {
  return LABEL_ROW_KEYS.some(key => String(label[key] ?? '').length > 16)
}

/**
 * 自制料单独排版。竖版在同一行显示字段名和值，二维码放在右下角。
 * 两个方向都按宽 75、走纸 100 mm 分页，卡高少 0.4 mm，防止设备像素取整多出一页。
 */
export function selfmadeLabelHtml(labels, size = LABEL_SIZE, translate = (key) => key) {
  const rotate = size?.rotate === true || (size?.w === 100 && size?.h === 75)
  const { w, h } = LABEL_SIZE
  const cardH = h - 0.4
  const style = `
    @page{size:${w}mm ${h}mm;margin:0}
    .sm-sheet,.sm-sheet *{box-sizing:border-box}
    .sm-sheet{width:${w}mm;height:${cardH}mm;max-height:${cardH}mm;
      border:0.35mm solid #000;padding:6mm;overflow:hidden;break-inside:avoid;page-break-inside:avoid;
      display:flex;flex-direction:column;justify-content:space-between;
      color:#000;font-family:"Microsoft YaHei","PingFang SC",Arial,sans-serif}
    .sm-page{width:${w}mm;height:${cardH}mm;position:relative;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
    .sm-page + .sm-page{break-before:page;page-break-before:always}
    .sm-sheet .sm-fields{display:flex;flex-direction:column;gap:5mm;min-width:0}
    .sm-sheet .sm-field{display:flex;align-items:flex-start;gap:1mm;font-size:4.4mm;line-height:1.2}
    .sm-sheet .sm-key{flex:none;max-width:55%;overflow-wrap:anywhere;letter-spacing:0.2mm}
    .sm-sheet .sm-value{flex:1;min-width:0;padding:0 1mm 0.6mm;border-bottom:0.3mm solid #000;
      font-weight:600;word-break:break-all}
    .sm-sheet img{align-self:flex-end;display:block;width:30mm;height:30mm;flex:none}
    ${rotate ? `
    .sm-page .sm-sheet{position:absolute;left:50%;top:50%;transform-origin:center;
      transform:translate(-50%,-50%) rotate(90deg) scale(${SELFMADE_ROTATION_SCALE})}` : ''}
    .sm-sheet .sm-compact{gap:2mm}
    .sm-sheet .sm-compact .sm-field{font-size:2.6mm;line-height:1.1}
    .sm-sheet .sm-compact .sm-key{max-width:40%;letter-spacing:0}
    .sm-sheet .sm-compact + img{width:36mm;height:36mm}
  `
  const cards = labels.map((label) => {
    const fields = labelRows(label).map(([k, v]) =>
      `<div class="sm-field"><span class="sm-key">${esc(translate(k))}：</span><span class="sm-value">${esc(v)}</span></div>`,
    ).join('')
    return `<div class="sm-page"><div class="sm-sheet">
      <div class="sm-fields${compactSelfmadeLabel(label) ? ' sm-compact' : ''}">${fields}</div>
      <img src="${esc(label.二维码图)}" alt="QR">
    </div></div>`
  })
  return '<style>' + style + '</style>' + cards.join('')
}
