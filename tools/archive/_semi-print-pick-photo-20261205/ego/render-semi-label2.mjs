// 2026-12-06:标签预览 —— 批次/生产日期按"过秤那天",补打印(12-20)仍是 12-04 那一套
import fs from 'node:fs'
import QRCode from 'qrcode'
import { buildLabel, semiLabelHtml } from './semiLabel.js'

const OUT = 'D:/YINJIA-main/_scratch/semi-label-preview'
fs.mkdirSync(OUT, { recursive: true })

const doc = {
  混料单号: 'PL2612059001', 工单号: 'GD-2026-10-0221', 工单行号: 1,
  产品编码: 'S031-1', 产品名称: 'S阻垢炭棒/滤芯', 规格型号: '28*12*178',
  计量单位: 'kg', 批次号: '',
}
// 两件都是 12-04 称的;这里模拟 12-20 才补打印(at 传 12-20)
const pieces = [
  { 序号: 1, 重量: 1.5, 批次号: '20261204', 生产日期: '2026-12-04' },
  { 序号: 2, 重量: 2.25, 批次号: '20261204', 生产日期: '2026-12-04' },
]
const labels = []
for (const p of pieces) {
  const l = buildLabel(p, doc, { at: '2026-12-20 10:30' })
  l.二维码图 = await QRCode.toDataURL(l.二维码内容, { margin: 0, width: 300, errorCorrectionLevel: 'M' })
  labels.push(l)
  console.log('label', p.序号, '→ 码 =', l.二维码内容, '| 批次 =', l.批次, '| 生产日期 =', l.生产日期, '| 重量 =', l.重量)
}

const sheet = semiLabelHtml(labels)
const style = (sheet.match(/<style>[\s\S]*?<\/style>/) || [''])[0]
const body = sheet.replace(/^<style>[\s\S]*?<\/style>/, '')
const blocks = body.split('<div class="lbl">').filter((s) => s.trim()).map((s) => '<div class="lbl">' + s)
const page = `${style}<div style="display:flex;gap:20px;padding:20px;background:#eef1f5">`
  + blocks.map((b) => `<div style="zoom:1.4;box-shadow:0 2px 10px rgba(0,0,0,.18)">${b}</div>`).join('')
  + '</div>'
fs.writeFileSync(`${OUT}/labels.html`, page, 'utf8')
console.log('written', OUT)
