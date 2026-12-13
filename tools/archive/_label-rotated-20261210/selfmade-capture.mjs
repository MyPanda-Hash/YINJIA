import fs from 'node:fs'
const captured = { html: '' }
function makeEl(tag) {
  return { tagName: String(tag).toUpperCase(), id: '', innerHTML: '', textContent: '', style: {}, children: [],
    appendChild(c) { this.children.push(c); if (c && c.id === 'yj-print-host') captured.html = c.innerHTML; return c }, remove() {} }
}
const head = makeEl('head'), body = makeEl('body')
globalThis.document = { title: '', head, body, createElement: makeEl, getElementById: () => null, addEventListener() {}, removeEventListener() {} }
globalThis.window = { addEventListener() {}, removeEventListener() {}, print() {} }
globalThis.requestAnimationFrame = (cb) => { cb(); return 1 }
const QR = await import('file:///D:/workspace/yinjia/frontend/node_modules/qrcode/lib/index.js')
const lib = QR.default && QR.default.toDataURL ? QR.default : QR
const qr = await lib.toDataURL('BK1-D/10#261025#12.5', { margin: 1, errorCorrectionLevel: 'M' })
const { selfmadeLabelHtml } = await import('file:///D:/workspace/yinjia/frontend/src/business/selfmadeLabel.js')
const html = selfmadeLabelHtml([{ 标题: '自制料标识卡', 物料编码: 'BK1-D/10', 物料批次: '261025', 物料重量: '12.5', 二维码内容: 'BK1-D/10#261025#12.5', 二维码图: qr }])
fs.writeFileSync('D:/workspace/yinjia/_scratch/label-diag/selfmade-card.html', '<!doctype html><meta charset="utf-8"><html><body style="margin:0">' + html + '</body></html>', 'utf8')
console.log('ok', html.length)
