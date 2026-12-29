/**
 * semiPick.js — 「手机扫码 · 半成品领料」的**纯逻辑**(2026-12-05)
 *
 * 【用户口径】
 *   「半成品领料:只要做一个记录就行,和其他领料一样,但是不用打印。只要扫码对应的二维码,
 *    就可以提交领走(是半成品仓实际不入库)。但是要有一个和混料记录一样的记录表在电脑端。」
 *
 * 【这一页的口径】
 *   · 新袋码为 `存货编码|批次号|重量|B复称流水号`，同时兼容原有标签;
 *   · 扫到的每一件都进清单,**同一件不能进两次**(件 id 是身份;没有件 id 时用「编码|批次」兜底);
 *   · 提交 = 生成一张领料记录(单号 BLL…)—— 不动库存、不出纸(用户口径)。
 *
 * 纯函数,`node --test` 可直接钉住(addSemiPiece / pickTotals / buildPickBody)。
 */

import { parseBarcode } from './scanPick.js'
import { isBagCode } from './semiLabel.js'

/**
 * 仅半成品页识别第四段。提交原串供服务端核验，复称流水号不能当作打印记录 id。
 * 旧标签、公司码和自制料码继续由 parseBarcode 解析。
 *
 * @param {string} raw 扫码枪/手输原串
 * @returns {{ok:boolean, code:string, batch:string, qty:number, boxQty:number, reason?:string}}
 */
export function parseSemiCode(raw) {
  const text = String(raw ?? '').trim()
  const parts = text.split('|')
  if (parts.length >= 4) {
    const [code, batch, weight] = parts
    const qty = Number(weight)
    if (!isBagCode(text) || !code.trim() || !batch.trim() || !Number.isFinite(qty) || qty <= 0) {
      return { ok: false, code: '', batch: '', qty: 0, boxQty: 0, reason: 'too-many' }
    }
    return { ok: true, code: code.trim(), batch: batch.trim(), qty, boxQty: qty }
  }
  const p = parseBarcode(text)
  if (!p.ok) return { ok: false, code: '', batch: '', qty: 0, boxQty: 0, reason: p.reason || 'no-code' }
  const qty = Number(p.qty ?? p.boxQty ?? 0)
  const q = Number.isFinite(qty) && qty > 0 ? qty : 0
  return { ok: true, code: p.code, batch: p.batch || '', qty: q, boxQty: q }
}

/**
 * 这一件的身份键:有打印记录 id 用它(唯一);否则用「编码|批次|码内重量」。
 *
 * 为什么兜底键要带重量:标签码现在带重量,同一批次的多件重量不同 ⇒ 带上重量才能区分;
 * 不带重量的老码仍按「编码|批次」去重(那时本来也分不出件)。
 */
export function keyOfPiece(p) {
  const id = Number(p?.打印记录id)
  if (Number.isFinite(id) && id > 0) return `id:${id}`
  const code = String(p?.半成品编码 ?? '').trim()
  const batch = String(p?.批次号 ?? '').trim()
  const w = Number(p?.重量)
  const wKey = Number.isFinite(w) && w > 0 ? String(Math.round(w * 10000) / 10000) : ''
  return `cb:${code}|${batch}|${wKey}`
}

/**
 * 往清单里加一件(重复扫同一件 → 不加,返回 added=false 并说明原因)。
 *
 * 为什么按"件"去重:一件半成品只能被领走一次;扫两下就记两行,记录表上就凭空多出一件不存在的货。
 * ⚠ 没有件 id 时按「编码|批次」去重 —— 同批次的多件现场要逐个扫,但**扫同一张标签两次**会被挡下。
 *
 * @param {Array<object>} list 当前清单
 * @param {object} piece 后端 /px/semi/pick/scan 返回的那一份
 * @returns {{list:Array<object>, added:boolean, reason?:'dup'|'nocode'}}
 */
export function addSemiPiece(list, piece) {
  const cur = Array.isArray(list) ? list.slice() : []
  const code = String(piece?.半成品编码 ?? '').trim()
  if (!code) return { list: cur, added: false, reason: 'nocode' }
  const key = keyOfPiece(piece)
  if (cur.some((x) => keyOfPiece(x) === key)) return { list: cur, added: false, reason: 'dup' }
  cur.push({ ...(piece || {}) })
  return { list: cur, added: true }
}

/** 清单汇总(件数 / 件重合计 / 未匹配打印记录的件数) */
export function pickTotals(list) {
  const arr = Array.isArray(list) ? list : []
  let sum = 0
  let unmatched = 0
  for (const p of arr) {
    const w = Number(p?.重量)
    if (Number.isFinite(w)) sum += w
    if (!p?.匹配) unmatched += 1
  }
  return { 件数: arr.length, 件重合计: Math.round(sum * 10000) / 10000, 未匹配件数: unmatched }
}

/**
 * 提交载荷:只带后端要的键(其它本地字段如 `匹配`/`提示` 不往服务端塞)。
 *
 * @param {Array<object>} list 清单
 * @returns {{明细:Array<object>}}
 */
export function buildPickBody(list) {
  const rows = (Array.isArray(list) ? list : []).map((p) => ({
    打印记录id: Number(p?.打印记录id) || 0,
    半成品编码: String(p?.半成品编码 ?? '').trim(),
    半成品名称: String(p?.半成品名称 ?? '').trim(),
    规格型号: String(p?.规格型号 ?? '').trim(),
    计量单位: String(p?.计量单位 ?? '').trim(),
    批次号: String(p?.批次号 ?? '').trim(),
    重量: Number(p?.重量) || 0,
    二维码内容: String(p?.二维码内容 ?? '').trim(),
    混料单号: String(p?.混料单号 ?? '').trim(),
    工单号: String(p?.工单号 ?? '').trim(),
    工单行号: Number(p?.工单行号) || 0,
    备注: p?.匹配 === false ? '未匹配半成品打印记录' : '',
  }))
  return { 明细: rows.filter((r) => r.半成品编码) }
}
