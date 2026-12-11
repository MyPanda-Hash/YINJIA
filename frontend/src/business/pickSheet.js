/**
 * pickSheet.js — 「扫码领料 · 用料表」的纯逻辑(2026-12-11,方案 v4.4 §2~§3)
 *
 * 为什么单独一个模块:用料表的核心规则(本批需求怎么算、默认勾什么、能提交哪些行、合计对不对)
 * 都要能 `node --test` 钉住边界;`MobilePickCreate.vue` 只负责交互与请求。
 *
 * <h3>用户口径(方案 §0 / §3.1)</h3>
 * ②「生成领料单的时候能够看到这个,然后可以修改当前本批次的内容」⇒ 生单前的**可编辑用料表**;
 * ⑤「分批……相当于增加了一个领料台账」⇒ 每批一张台账;
 * ④「损耗量……能超额领取就不管」⇒ 需求不含损耗量,超领**只提示不拦**。
 *
 * <h3>四个数不能混(方案 §3.5,这里是唯一实现)</h3>
 * <pre>
 *   总计划生产数量 Q  = plang.pl_sl(排产数量)
 *   总需求 D          = 单件用量 × Q            —— 只展示,从不落库
 *   本批生产数量 Qb   = 顶部输入,默认 = pl_sl − Σ(未作废批次的生产数量)
 *   参考需求 Db       = 单件用量 × Qb           —— 行上「需求」列,只作参考(不给它定死请领数)
 *   本批请领 Qr       = 行上输入框(**现场填**)   —— 生单时落 wo_pick_line.需求数量
 *   已领              = 已提交待审核 + 已审核过账 —— **不含**本批尚未提交的请领
 *   实发              = 单据页扫物料码/勾批次后填 —— 生单时一律 0
 * </pre>
 *
 * 🔴 2026-12-11 二期修正(用户口径):「生成组装领料单是需要能够填写当前提交的领料单的**需求数量**
 * 而不是领取数量」。所以用料表那一列输入的是**请领数量**(→ `需求数量`),
 * 不是实发(→ `实领数量`);实发仍按老动线在单据页扫批次后产生。
 * 默认值取「可领」= 参考需求 − 已领(方案 §3.1),现场可改小/清零/改大(超需求只提示)。
 *
 * ⚠ 前端改「本批生产数量」时**本地按 `单件用量 × Qb` 重算参考需求**,不重复请求(方案 §2.1)。
 */

import { round4 } from './mobilePick.js'

/**
 * 后端 `/px/mobilePick/pickSheet` → 页面行模型。
 *
 * 半成品行(编码含 `**TB`)只显示不领料(方案 §2.2):`是否半成品` 原样带过来,
 * **默认不勾**,数量恒 0 —— 它不计入本批请领行,也不参与进度(与既有「半成品·免领」同口径)。
 *
 * @param {any} sheet 后端返回(含 `行` / `生产数量` / `已领合计` 等)
 * @returns {any[]} 每行 { 行序, 编码, 名称, 规格, 单位, 单件用量, 需求, 已领, 可领, 半成品, 勾, 请领 }
 */
export function toSheetRows(sheet) {
  const list = Array.isArray(sheet?.行) ? sheet.行 : []
  return list.map((r) => {
    const semi = !!r?.是否半成品
    const need = round4(r?.需求数量)
    const got = round4(r?.已领数量)
    const can = round4(r?.可领数量)
    return {
      行序: Number(r?.行序) || 0,
      编码: String(r?.物料编码 ?? '').trim(),
      名称: String(r?.物料名称 ?? '').trim(),
      规格: String(r?.规格型号 ?? '').trim(),
      单位: String(r?.计量单位 ?? '').trim(),
      单件用量: round4(r?.单件用量),
      需求: need,
      总需求: round4(r?.总需求数量),
      已领: got,
      可领: can,
      半成品: semi,
      // 默认:BOM 行全勾、请领 = 可领(方案 §3.1)。两处例外,都写在这里免得页面各写一套:
      //   ① 半成品 —— 只显示不领料;
      //   ② 可领 ≤ 0(这一批之前已经领满 / 超领)—— 勾着但数量 0 等于"本批不发",反而误导,
      //      故默认不勾(现场要超领时自己勾上再填)。
      勾: !semi && can > 0,
      请领: !semi && can > 0 ? can : 0,
    }
  })
}

/**
 * 本批生产数量变化 → **本地**重算每行的「本批需求」(方案 §2.1 末段:不重复请求后端)。
 *
 * <p>只重算**需求**与**可领**;「请领」按下面两条处理 —— 既不悄悄冲掉现场填的数,也不让
 * 默认值停在旧量上:
 * <ol>
 *   <li>「请领」原本就等于**旧可领**(= 页面给的默认值,没动过)⇒ 跟着新可领走;</li>
 *   <li>现场**自己改过**(不等旧可领)⇒ 原样保留,超需求时由页面标红提示(方案 §3.1「不拦」)。</li>
 * </ol>
 *
 * @param {any[]} rows {@link toSheetRows} 的结果
 * @param {number} prodQty 本批生产数量 Qb
 * @returns {any[]} 新数组(不改入参)
 */
export function recalcNeed(rows, prodQty) {
  const qb = round4(prodQty)
  return (Array.isArray(rows) ? rows : []).map((r) => {
    if (r.半成品) return { ...r, 需求: 0, 可领: 0 }
    const need = round4(round4(r.单件用量) * qb)
    const can = round4(need - round4(r.已领))
    const wasDefault = Math.abs(round4(r.请领) - round4(r.可领)) < 0.0001
    return { ...r, 需求: need, 可领: can, 请领: wasDefault ? Math.max(0, can) : r.请领 }
  })
}

/**
 * 合计(底部「合计:请领 N 项 …」与提交闸门共用)。
 *
 * @param {any[]} rows {@link toSheetRows} 的结果
 * @returns {{ chosen: number, qtySum: number, needSum: number, overRows: string[], emptyRows: string[] }}
 *          chosen=勾了且数量>0 的行数;overRows=请领数量 > 可领的物料编码(超领**只提示**)
 */
export function sheetTotals(rows) {
  const list = Array.isArray(rows) ? rows : []
  let chosen = 0
  let qtySum = 0
  let needSum = 0
  const overRows = []
  const emptyRows = []
  for (const r of list) {
    if (r?.半成品) continue
    needSum += round4(r?.需求)
    if (!r?.勾) continue
    const q = round4(r?.请领)
    if (q <= 0) { emptyRows.push(String(r?.编码 || '')); continue }
    chosen++
    qtySum += q
    // 超需求:请领 > 参考需求(可领可为负)⇒ 只提示,不拦(方案 §3.1 / §2.4.3)
    if (q > round4(r?.可领) + 0.0001) overRows.push(String(r?.编码 || ''))
  }
  return { chosen, qtySum: round4(qtySum), needSum: round4(needSum), overRows, emptyRows }
}

/**
 * 能不能生成本批(提交闸门 = **至少一行勾了且数量 > 0**)。
 *
 * <p>为什么不是"全部行都要有数量":用户口径是「改成本批内容」——
 * 这一批不发的料就是**不勾/清零**,拿"每行都要有"去卡等于把分批做回了全量。
 *
 * @param {any[]} rows
 * @param {number} prodQty 本批生产数量(必须 > 0,方案 §3.5)
 * @returns {{ ok: boolean, reason?: 'no-qty'|'no-prod' }}
 */
export function canGenerate(rows, prodQty) {
  if (!(round4(prodQty) > 0)) return { ok: false, reason: 'no-prod' }
  const t = sheetTotals(rows)
  if (t.chosen <= 0) return { ok: false, reason: 'no-qty' }
  return { ok: true }
}

/**
 * 组装成 `/px/mobilePick/generateBatch` 的入参(方案 §3.2)。
 *
 * <p>🔴 **`数量` 的语义 = 本批「请领数量」(写进 `wo_pick_line.需求数量`)**,不是实发/已领。
 * 2026-12-11 二期按用户口径修正:「生成组装领料单是需要能够填写当前提交的领料单的**需求数量**
 * 而不是领取数量」—— 用料表上填多少,生出来的单「请领数量」就是多少,「实发/已领」从 0 起,
 * 由现场在单据页扫物料码 + 勾批次后再填(库存账是 (物料,仓库,批号) 三级,生单时没有批次依据)。
 *
 * <p>只带**勾了且请领 > 0** 的行 —— 服务端「没传的行不写」= 本批不领这一项,
 * 不是删需求(下次再扫那一行还在,剩余数量照旧,方案 §3.4)。
 *
 * @param {any[]} rows {@link toSheetRows} 的结果
 * @param {{ woNo: string, line: number, prodQty: number }} head
 * @returns {{ woNo: string, line: number, 生产数量: number, 行: {物料编码:string, 数量:number, 行序:number}[] }}
 */
export function buildGeneratePayload(rows, head = {}) {
  const list = (Array.isArray(rows) ? rows : [])
    .filter((r) => r && !r.半成品 && r.勾 && round4(r.请领) > 0)
    .map((r) => ({ 物料编码: String(r.编码 || '').trim(), 数量: round4(r.请领), 行序: Number(r.行序) || 0 }))
  return {
    woNo: String(head.woNo || '').trim(),
    line: Number(head.line) || 0,
    生产数量: round4(head.prodQty),
    行: list,
  }
}

/**
 * 全选 / 全不选(表头那颗勾选框)。
 *
 * @param {any[]} rows
 * @param {boolean} on
 */
export function checkAllRows(rows, on) {
  return (Array.isArray(rows) ? rows : []).map((r) => {
    if (r.半成品) return r
    if (on) {
      const can = round4(r.可领)
      return { ...r, 勾: true, 请领: round4(r.请领) > 0 ? r.请领 : (can > 0 ? can : 0) }
    }
    return { ...r, 勾: false, 请领: 0 }
  })
}

/**
 * BOM 中途变更提示文案(方案 §3.5):本批读到的 BOM 与该工单行**首批**不同 ⇒ 要现场确认,
 * 不静默沿用旧快照、也不静默换料。
 *
 * @param {any} sheet 后端返回的 `BOM已变更` 段(空 = 没变)
 * @returns {string} 空串 = 不用提示
 */
export function bomChangedText(sheet) {
  const b = sheet?.BOM已变更
  if (!b) return ''
  const oldNo = String(b.首批单据编号 || '')
  const oldVer = String(b.首批版本号 || '')
  const newNo = String(b.当前单据编号 || '')
  const newVer = String(b.当前版本号 || '')
  if (!oldNo || !newNo) return String(b.提示 || '')
  return `BOM 已变更(${oldNo}${oldVer ? ' v' + oldVer : ''} → ${newNo}${newVer ? ' v' + newVer : ''}),请确认是否按新清单生成`
}

export { round4 }
