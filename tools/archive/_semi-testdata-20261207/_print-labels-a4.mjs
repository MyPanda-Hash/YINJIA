/**
 * _print-labels-a4.mjs — 把 labels.json 里的半成品标签排成 **A4 一张**(2 列 × 2 行)并出纸
 *
 * 走的是系统里同一套出纸逻辑:`business/semiLabel.js` 的 7 行版式 + 同一个二维码口径
 * (`物料编码|批次号|重量`),只是纸型从 100×120mm 单张改成 A4 拼版 —— 用户选的是
 * Kyocera ECOSYS M8124cidn(A4 激光机),不是车间标签机。
 *
 * 用法(在 frontend/ 下):node ../tools/archive/_semi-testdata-20261207/_print-labels-a4.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { fmtWeight } from '../../../frontend/src/business/semiLabel.js'

const here = dirname(fileURLToPath(import.meta.url))
const all = JSON.parse(readFileSync(join(here, 'labels.json'), 'utf8'))
// 只打有物料编码的(PL2610210002 是老单,产品编码为空 ⇒ 标签上出不了码,扫不动)
const labels = all.filter((l) => String(l.产品编码 || '').trim())

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 7 行(与 semiLabel.js 的 rowsOf 逐字同序:混料编号 / 工单号#行号 / 物料编码 / 物料规格 / 重量 / 批次 / 生产日期) */
function rowsOf(l) {
  const wo = String(l.工单号 || '').trim()
  const ln = Number(l.工单行号) || 0
  return [
    ['混料编号', l.混料单号],
    ['工 单 号', wo ? (ln > 0 ? `${wo}#${ln}` : wo) : ''],
    ['物料编码', l.产品编码],
    ['物料规格', l.规格型号],
    ['重　　量', l.重量 > 0 ? `${fmtWeight(l.重量)} ${l.计量单位 || ''}`.trim() : ''],
    ['批　　次', l.批次号],
    ['生产日期', l.生产日期],
  ]
}

// 二维码:与前端同一个 qrcode 库
const qrcode = (await import(pathToFileURL(join(here, '../../../frontend/node_modules/qrcode/lib/index.js')).href)).default
const cells = []
for (const l of labels) {
  const qr = await qrcode.toDataURL(l.二维码内容, { margin: 0, width: 260, errorCorrectionLevel: 'M' })
  const rows = rowsOf(l).map(([k, v]) => {
    const val = String(v ?? '').trim()
    return `<div class="row"><span class="k">${esc(k)}:</span><span class="v${val ? '' : ' empty'}">${esc(val)}</span></div>`
  }).join('')
  cells.push(`<div class="lbl"><div class="rows">${rows}</div><div class="qr"><img src="${qr}" alt="qr"></div></div>`)
}

const style = `
@page{size:A4 portrait;margin:8mm}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:"Microsoft YaHei","PingFang SC",Arial,sans-serif;color:#000}
.sheet{display:grid;grid-template-columns:100mm 100mm;gap:4mm;justify-content:center}
.lbl{position:relative;width:100mm;height:120mm;border:0.35mm solid #000;padding:9mm 8mm 6mm;overflow:hidden;break-inside:avoid}
.rows{display:flex;flex-direction:column;gap:3.4mm}
.row{display:flex;align-items:flex-end;gap:1.5mm;font-size:3.6mm;line-height:1.15}
.row .k{flex:none;width:22mm;white-space:pre;letter-spacing:0.2mm}
.row .v{flex:1;min-width:0;padding:0 1mm 0.6mm;border-bottom:0.3mm solid #000;font-weight:600;word-break:break-all}
.row .v.empty{font-weight:400}
.qr{position:absolute;right:8mm;bottom:8mm}
.qr img{width:24mm;height:24mm;display:block}
`

const html = `<!doctype html><html><head><meta charset="utf-8"><title>半成品标签 A4</title><style>${style}</style></head>`
  + `<body><div class="sheet">${cells.join('')}</div></body></html>`

const out = join(here, 'semi-labels-a4.html')
writeFileSync(out, html, 'utf8')
console.log(`[A4 拼版] ${labels.length} 张 → ${out}`)
for (const l of labels) console.log(`  ${l.混料单号} #${l.序号} ${l.产品编码} ${fmtWeight(l.重量)}${l.计量单位} 批次=${l.批次号} 码=${l.二维码内容}`)
