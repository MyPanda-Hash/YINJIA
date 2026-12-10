/**
 * selfmadeLabelPrint.js — 自制料**标识卡**的出纸(2026-12-10)
 *
 * <h3>为什么单独一个模块(而不是各页自己 `window.open` + 拼 HTML)</h3>
 * 自制料的标识卡有两个入口:
 * 1. 「自制料 · 制程记录录入」(`views/rd/SelfmadeEntry.vue`)右侧二维码格的「打印标识卡」;
 * 2. 「自制料 · 制程记录查询」(`views/rd/SelfmadeQuery.vue`)每行的「打印二维码」。
 *
 * 两个入口必须出**同一张纸**(同一份 `business/selfmadeLabel.js` 版式、同一个二维码内容
 * `材料名#主批次#总数量`)。以前两处各写一个 `window.open` + `document.write`(裸二维码),
 * 各写一份迟早版式/码制漂移 —— 这正是 2026-12-03 领料单踩过的坑。
 *
 * <h3>出纸通道</h3>
 * 统一走**页面内打印层** `printInPage`(全系统唯一的浏览器打印通道,见 `core/panel/printChannel.js`)。
 * 不走打印站点队列:这张卡是人在电脑前点一下打,和生产领料单/半成品标那种"手机上点、车间机器出纸"
 * 不是同一个场景;真要接站点,只需在这里换 `queueToPrintStation`(版式不变)。
 */
import * as QRCodeMod from 'qrcode'
import { printInPage } from '../core/panel/printChannel.js'
import { selfmadeLabelOf, selfmadeLabelHtml, LABEL_TITLE } from './selfmadeLabel.js'

/**
 * 二维码图(dataURL):与标识卡/打印站点同一个 `qrcode` 库。
 * 失败返回空串(卡照打,只是右下角留虚线框) —— 不让"码画不出来"把整张卡废掉。
 */
export async function qrDataUrl(text) {
  const content = String(text || '').trim()
  if (!content) return ''
  try {
    const lib = typeof QRCodeMod?.toDataURL === 'function'
      ? QRCodeMod
      : (typeof QRCodeMod?.default?.toDataURL === 'function' ? QRCodeMod.default : null)
    if (!lib) return ''
    return await lib.toDataURL(content, { margin: 1, width: 240, errorCorrectionLevel: 'M' })
  } catch {
    return ''
  }
}

/**
 * 打一张自制料标识卡。
 *
 * @param {object} src 行数据:{ 材料名, 主批次, 总数量 }(查询页)/ 录入页的 `head` + 总数量;
 *                     也收已映射好的 `{ 物料编码, 物料批次, 物料重量 }`
 * @param {{no?: string, qrImage?: string}} [opt] no = 单据编号(打印任务名/另存 PDF 文件名用)
 * @returns {Promise<boolean>} true = 已交给浏览器打印;false = 没填全或浏览器拒了
 */
export async function printSelfmadeLabel(src, opt = {}) {
  const label = selfmadeLabelOf(src)
  // 材料名/主批次没填全 ⇒ 出不了码,也就不出纸(与页面上「自动生成」的判据一致)
  if (!label.二维码内容) return false
  if (!label.二维码图) label.二维码图 = String(opt.qrImage || '') || await qrDataUrl(label.二维码内容)
  const no = String(opt.no || '').trim()
  return printInPage(no ? `${LABEL_TITLE} ${no}` : LABEL_TITLE, selfmadeLabelHtml([label]))
}
