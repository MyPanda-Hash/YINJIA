import { writeFile } from 'node:fs/promises'
import { selfmadeLabelOf, selfmadeLabelHtml } from '../../frontend/src/business/selfmadeLabel.js'
import QRCode from '../../frontend/node_modules/qrcode/lib/index.js'

// 现场照片那张单：材料名 HP-12 / 主批次 261111111111 / 总数量 175
const label = selfmadeLabelOf({ 材料名: 'HP-12', 主批次: '261111111111', 总数量: 175 })
label.二维码图 = await QRCode.toDataURL(label.二维码内容, { margin: 1, width: 240, errorCorrectionLevel: 'M' })
await writeFile(new URL('./round-01-label-75x100.html', import.meta.url), selfmadeLabelHtml([label]))
console.log(JSON.stringify({ qr: label.二维码内容, html: label.二维码内容 ? selfmadeLabelHtml([label]).length : 0 }))
