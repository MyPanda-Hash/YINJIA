/** 两个入口共用同一个打印预览，出纸走页面内打印层。 */
import QRCode from 'qrcode'
import { printInPage } from '../core/panel/printChannel.js'
import { compactSelfmadeLabel, selfmadeLabelOf, selfmadeLabelHtml, LABEL_TITLE } from './selfmadeLabel.js'

/** 每次称重单独生成快照，卡面与二维码始终对应同一个输入。 */
export async function prepareSelfmadeLabel(src) {
  const label = selfmadeLabelOf(src)
  if (!label.二维码内容) return null
  // 常规卡沿用原来的 240 px 码图。长卡按每个模块 6 px 绘制，防止密集码取整后难以识读。
  const qr = compactSelfmadeLabel(label) ? { margin: 4, scale: 6 } : { margin: 1, width: 240 }
  const image = await QRCode.toDataURL(label.二维码内容, { ...qr, errorCorrectionLevel: 'M' })
  return Object.freeze({ ...label, 二维码图: image })
}

export function printSelfmadeLabel(label, { no, rotate = false, translate }) {
  if (!label?.二维码图 || !label.二维码内容) return false
  const title = translate(LABEL_TITLE)
  return printInPage(no ? `${title} ${no}` : title, selfmadeLabelHtml([label], { rotate }, translate))
}
