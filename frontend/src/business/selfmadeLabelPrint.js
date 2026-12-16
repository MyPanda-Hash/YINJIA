/** 两个入口共用同一个打印预览，出纸走页面内打印层。 */
import QRCode from 'qrcode'
import { printInPage } from '../core/panel/printChannel.js'
import { selfmadeLabelOf, selfmadeLabelHtml, LABEL_TITLE } from './selfmadeLabel.js'

/** 每次称重单独生成快照，卡面与二维码始终对应同一个输入。 */
export async function prepareSelfmadeLabel(src) {
  const label = selfmadeLabelOf(src)
  if (!label.二维码内容) return null
  const image = await QRCode.toDataURL(label.二维码内容, { margin: 4, width: 360, errorCorrectionLevel: 'M' })
  return Object.freeze({ ...label, 二维码图: image })
}

export function printSelfmadeLabel(label, { no, size, translate }) {
  if (!label?.二维码图 || !label.二维码内容) return false
  const title = translate(LABEL_TITLE)
  return printInPage(no ? `${title} ${no}` : title, selfmadeLabelHtml([label], size, translate))
}
