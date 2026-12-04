/**
 * mobileMixApi.js — 「混料完成确认 / 混料记录扫码」两个手机页共用的取数(2026-12-07)
 *
 * 两个页面都很薄(一个列表 + 一个详情),但都要读同一组接口:
 *   GET  /px/mix/unconfirmed  待确认清单(已提交 + 确认人为空)
 *   POST /px/mix/confirm      确认一张单(写「确认人」= 当前账号)
 *   GET  /px/mix/bySemi       扫半成品标签码 → 反查混料记录
 * 把这层单独放,页面只做版面;接口口径(参数名/返回键)改一处就够。
 */
import request from '@core/request'

/** 半成品标签二维码 = `物料编码|批次号|重量` —— 只取前两段做定位(重量不参与) */
export function parseSemiQr(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return { ok: false, code: '', batch: '', reason: 'empty' }
  const parts = s.split('|').map((x) => String(x ?? '').trim())
  const code = parts[0] || ''
  if (!code) return { ok: false, code: '', batch: '', reason: 'no-code' }
  return { ok: true, code, batch: parts[1] || '', weight: parts[2] || '', reason: '' }
}

/** 待确认清单 */
export async function loadUnconfirmed(keyword) {
  const res = await request.get('/px/mix/unconfirmed', {
    params: { keyword: String(keyword || '').trim() || undefined },
  })
  const body = res?.data && typeof res.data === 'object' ? res.data : res || {}
  return Array.isArray(body.list) ? body.list : []
}

/** 确认一张单 → 返回 {单据编号, 确认人, 是否已确认过} */
export async function confirmDoc(docNo) {
  const res = await request.post('/px/mix/confirm', { 单据编号: String(docNo || '').trim() })
  return res?.data?.data || res?.data || {}
}

/** 扫半成品码 → 反查混料记录 */
export async function lookupBySemi(code, batch) {
  const res = await request.get('/px/mix/bySemi', {
    params: { code: String(code || '').trim(), batch: String(batch || '').trim() || undefined },
  })
  return res?.data?.data || res?.data || {}
}
