/**
 * semiLabelPrint.js — 半成品标识卡的**出纸**逻辑(2026-12-07 抽出来给两处共用)
 *
 * <h3>为什么单独一个模块</h3>
 * 半成品标识卡有两个出纸入口:
 * 1. 「半成品称重 · 打标」单据页整锅确认后逐袋首打，也可单袋补打。
 * 2. 「扫码混料」列表页的**已完成单据**上直接「补打标识卡」(`MobileMixScan.vue`)——
 *    用户口径(2026-12-07):「补打印标识卡,直接改成在已完成订单单据里面打印就可以。」
 *
 * 两处必须打**同一张纸**(同一套 `business/semiLabel.js` 版式、同一份二维码口径、同样"补打只重出纸
 * 不改重量/批次/生产日期"),所以把"拼标签 HTML → 本机打印层出纸 → 逐件累加打印次数"收在这里,
 * 两页只负责取数与提示。各写一份迟早两边纸张不一样(这正是 2026-12-03 领料单踩过的坑)。
 *
 * <h3>口径(沿用 2026-12-06 用户口径)</h3>
 * 「后面补打印的都是第一次生成的重量」—— 标签上的 **批次 / 生产日期 / 重量** 取这一件自己落库的值
 * (`wo_semi_print` 那一行),补打只重出纸、不改任何一个数;件上没有码的老件才按抬头 + 本件重量现算。
 */
import { h } from 'vue'
import * as QRCodeMod from 'qrcode'
import request from '@core/request'
import { labelSize } from '../core/panel/labelPaper.js'
import { ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { unwrapStrict } from '@/business/engine'
import { printInPage } from '@core/panel/printChannel'
import { buildLabel, labelMixNo, semiLabelHtml, qrTextOf, LABEL_TITLE } from '@/business/semiLabel'
import { PRINT_TYPE_SEMI_LABEL, queueToPrintStation } from '@/business/printStation'

/** `yyyy-MM-dd HH:mm`(标签上的打印时间) */
export function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 与打印站点共用 qrcode 库。生成失败返回空串，半成品首打和补打停止发送。 */
export async function qrDataUrl(text) {
  const content = String(text || '').trim()
  if (!content) return ''
  try {
    const lib = typeof QRCodeMod?.toDataURL === 'function'
      ? QRCodeMod
      : (typeof QRCodeMod?.default?.toDataURL === 'function' ? QRCodeMod.default : null)
    if (!lib) return ''
    return await lib.toDataURL(content, { margin: 0, width: 220, errorCorrectionLevel: 'M' })
  } catch {
    return ''
  }
}

// 首打每袋一张。仅补打选择份数，整锅补打的份数作用于每袋。
export async function askLabelCopies(title, summary, perBag = false) {
  try {
    const message = h('div', [
      h('div', summary),
      h('strong', { style: { display: 'block', marginTop: '10px' } },
        (perBag ? tt('每袋打印张数') : tt('打印张数')) + ' (1–100)'),
    ])
    const { value } = await ElMessageBox.prompt(message, title, {
      inputType: 'number', inputValue: '1',
      inputPattern: /^(?:[1-9]\d?|100)$/, inputErrorMessage: tt('打印张数须为 1 到 100 的整数'),
      confirmButtonText: tt('打印'), cancelButtonText: tt('取消'),
    })
    return Number(value)
  } catch (e) {
    if (e === 'cancel' || e === 'close') return null
    throw e
  }
}

/**
 * 每件按所选张数打印，每张一页，打印次数按操作逐件累计。
 *
 * <p>出纸通道(2026-12-07 起,按现场实际情况分流):
 * ① **先走打印电脑**(`SEMI_LABEL` 类型,站点勾了「半成品标识卡」且在线)—— 车间那台标签机出纸,
 *    这才是现场真正常用的路径(手机本身没有标签机);
 * ② 站点没勾/不在线 ⇒ 退回**本机打印层**(`printInPage`,浏览器出一张,热敏标签机自己排页)。
 *
 * <p>打印失败**不回滚业务**(件已经在库里了),返回 `ok:false` 由调用方提示重打即可 ——
 * 与混料单打印同一条口径。
 *
 * @param {{ docNo: string, head?: object, pieces?: any[], copies?: number, paper?: string, reprint?: boolean }} p
 *   `head` = `/px/semi/print/doc` 的抬头(产品编码/批次号…);`pieces` = 该单的件(每件带 行id/重量/批次号)
 * @returns {Promise<{ok: boolean, count: number, mode?: 'station'|'page'}>} count = 本次出纸张数
 */
export async function printPieceLabels({ docNo, head, pieces, copies = 1, paper = '75x100', reprint = false } = {}) {
  const items = (Array.isArray(pieces) ? pieces : []).filter(Boolean)
  if (!items.length || !Number.isInteger(copies) || copies < 1 || copies > 100) return { ok: false, count: 0 }
  const h = head || {}
  const at = nowText()
  const labels = []
  for (const p of items) {
    const batch = String(p.批次号 || h.批次号 || '').trim()
    const qrText = String(p.二维码内容 || '').trim() || qrTextOf(h.产品编码, batch, p.重量)
    const qrImage = await qrDataUrl(qrText)
    if (!qrImage) return { ok: false, count: 0 }
    // 件上的 批次号/生产日期 优先(补打保持第一次称重那天),老件才回落到抬头/当天
    // 同一件只生成一次二维码、登记一次打印，份数只影响出纸。
    const label = buildLabel({ ...p, 二维码内容: qrText }, h, { qrImage, at })
    for (let i = 0; i < copies; i++) labels.push(label)
  }
  const no = String(docNo || h.混料单号 || '').trim()
  // 补打弹窗打开期间可能有人整锅撤回或重称。出纸前核对保存的行，不能按袋序套用新袋。
  if (reprint) {
    const fresh = unwrapStrict(await request.get('/px/semi/print/doc', { params: { docNo: no } }))
    const rows = new Map((fresh.明细 || []).map(p => [p.行id, p]))
    if (fresh.混料单号 !== no || fresh.产品编码 !== h.产品编码 || rows.size !== h.明细?.length ||
        items.some(p => {
          const row = rows.get(p.行id)
          return !row || row.序号 !== p.序号 || row.二维码内容 !== p.二维码内容 ||
            row.重量 !== p.重量 || row.生产日期 !== p.生产日期 || row.批次号 !== p.批次号
        })) throw new Error(tt('本锅复称记录已变动，请刷新后核对'))
  }
  const result = await sendLabels(h, no, labels, false, paper)
  if (result.ok) await markPrinted(items)
  return result
}

/** 框标和称重标共用打印通道，各自登记打印次数。 */
export async function sendLabels(h, no, labels, frame = false, paper = '75x100') {
  const size = labelSize(paper)

  // ① 打印电脑(车间标签机):任务里带每张标签的全文与二维码图
  const stationRes = await queueToPrintStation({
    类型: PRINT_TYPE_SEMI_LABEL,
    标题: LABEL_TITLE,
    工单号: String(h.工单号 || '').trim(),
    工单行号: Number(h.工单行号) || 0,
    产品名称: String(h.产品名称 || '').trim(),
    规格型号: String(h.规格型号 || '').trim(),
    领料单号: no,
    标签: labels.map((l) => ({
      纸宽: size.w, 纸高: size.h,
      混料编号: labelMixNo(l),
      工单号: l.工单号,
      工单行号: l.工单行号,
      物料编码: l.物料编码,
      物料规格: l.物料规格,
      重量: l.重量,
      计量单位: l.计量单位,
      批次: l.批次,
      生产日期: l.生产日期,
      二维码内容: l.二维码内容,
      二维码图: l.二维码图,
    })),
    来源: frame ? 'frameLabel' : 'semiLabel',
  })
  if (stationRes?.queued) {
    return { ok: true, count: labels.length, mode: 'station' }
  }
  // 超时无法判断服务端是否已入队，避免再从浏览器打一遍。
  if (!['no-subscriber', 'station-off'].includes(stationRes?.reason)) {
    return { ok: false, count: 0, mode: 'unknown' }
  }

  // ② 本机打印层
  const ok = printInPage(`${LABEL_TITLE} ${no}`, semiLabelHtml(labels, size))
  if (!ok) return { ok: false, count: 0 }
  return { ok: true, count: labels.length, mode: 'page' }
}

/** 出纸后逐件累加打印次数(失败不影响出纸,只影响"待打/已打"的判据) */
async function markPrinted(items) {
  // 等待登记完成再刷新单据，登记失败时不自动重复出纸。
  await Promise.allSettled(items.map(async p => {
    const res = await request.post('/px/semi/print/printed', { 行id: p.行id })
    const count = Number((res.data?.data || res.data)?.打印次数)
    if (count > 0) p.打印次数 = count
  }))
}
