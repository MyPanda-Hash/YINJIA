// 2026-12-05 第二轮:把半成品标签渲染成 HTML 预览,供 ego 截图对照用户样张
// 直接 import 业务纯逻辑(Node 可直接跑),二维码用 frontend 里现成的 qrcode 库生成
import fs from 'node:fs'
import QRCode from 'qrcode'
import { buildLabel, semiLabelHtml, qrTextOf } from './semiLabel.js'

const OUT = 'D:/YINJIA-main/_scratch/semi-label-preview'
fs.mkdirSync(OUT, { recursive: true })

const doc = {
  混料单号: 'PL2612059001',
  工单号: 'GD-2026-10-0221',
  工单行号: 1,
  产品编码: 'S031-1',
  产品名称: 'S阻垢炭棒/滤芯',
  规格型号: '28*12*178',
  计量单位: 'kg',
  批次号: 'SX-20261205',
}
const pieces = [
  { 序号: 1, 重量: 1.5 },
  { 序号: 2, 重量: 2.25 },
]

const labels = []
for (const p of pieces) {
  const qrText = qrTextOf(doc.产品编码, doc.批次号, p.重量)
  const qrImage = await QRCode.toDataURL(qrText, { margin: 0, width: 300, errorCorrectionLevel: 'M' })
  const l = buildLabel({ ...p, 二维码内容: qrText }, doc, { qrImage, at: '2026-12-05 18:50' })
  labels.push(l)
  console.log('label', p.序号, '→ 二维码内容 =', l.二维码内容, '| 重量行 =', l.重量, '| 生产日期 =', l.生产日期)
}

const sheet = semiLabelHtml(labels)
// 预览页:黑白分明、把两张标签并排缩放显示(打印时仍用原尺寸 mm)
const html = `<!doctype html><html><head><meta charset="utf-8"><title>半成品标签预览</title>
<style>
  body{margin:0;background:#eef1f5;font-family:"Microsoft YaHei",Arial,sans-serif}
  .wrap{display:flex;gap:24px;padding:24px}
  .zoom{zoom:1.35;box-shadow:0 2px 10px rgba(0,0,0,.18)}
</style></head><body>
<div class="wrap">
${labels.map(() => '<div class="zoom">__LABEL__</div>').join('')}
</div>
<script>/*host*/</script>
</body></html>`

// 把 semiLabelHtml 产出的 <style>+标签块原样塞进预览容器(每张一份)
const oneLabel = sheet.replace(/^<style>[\s\S]*?<\/style>/, '')
const styleBlock = (sheet.match(/^<style>[\s\S]*?<\/style>/) || [''])[0]
const parts = oneLabel.split('<div class="lbl">').filter((s) => s.trim())
const blocks = parts.map((s) => '<div class="lbl">' + s)
const page = `<style>${(styleBlock.match(/<style>([\s\S]*)<\/style>/) || ['', ''])[1]}</style>`
  + `<div style="display:flex;gap:20px;padding:20px;background:#eef1f5">`
  + blocks.map((b) => `<div style="zoom:1.4;box-shadow:0 2px 10px rgba(0,0,0,.18)">${b}</div>`).join('')
  + `</div>`
fs.writeFileSync(`${OUT}/labels.html`, page, 'utf8')
// 另存一份"单张、原尺寸"的打印用 HTML,便于直接看 @page 效果
fs.writeFileSync(`${OUT}/labels-print.html`, sheet, 'utf8')
console.log('written:', OUT)
