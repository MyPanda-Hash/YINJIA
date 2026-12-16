/**
 * mobileReturn.js — 手机扫码 · **生产退料**的纯逻辑(2026-11-18 第四轮:改成与「生产领料/扫码混料」同构的明细页)
 *
 * <h3>用户口径(原话)</h3>
 * 「生产退料也要扫码到明细行再扫物料码退料,要和(扫码混料一样)对齐生产领料。」
 *
 * ⇒ 页面结构与作业方式与「生产领料单」(`MobilePickDoc.vue`)/「混料单明细」(`MobileMixDoc.vue`)一致:
 *   列表页查单 → 进**单据明细页** → 扫物料码**解锁对应的明细行** → 填退料数量 → 「确认」记下
 *   (记在该行上,不再另开一张"本次退料"清单)→ 底栏「提交退料」一次性生成生产退料单。
 *
 * <h3>为什么"确认"只记在行上、不逐笔落库</h3>
 * 退料的落库单位是**一整张生产退料单**(`bl_material_ret` 头 + 明细,`wo_pick_return` 台账),
 * 后端没有"退料草稿行"这张表(领料有 `wo_pick_line` 可以逐行写入,退料没有)。
 * 所以逐项「确认」在页面上累加,「提交」时才一次交给 `POST /px/mobilePick/submitReturn` ——
 * 这与领料侧"逐行写库"是不同层的东西,不是漏做;提交流程本身完全一致。
 *
 * <h3>数量口径(后端同一真源)</h3>
 * 可退 = 已领 − 已退(累计,可分批退);判据与 `MobilePickController.returnScan/submitReturn`
 * 完全一致,页面只是把服务端给的数摆出来,不自己造规则。
 */

/** 四位小数取整(与后端 decimal 口径一致,消掉浮点尾差) */
export function round4(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return 0
  return Math.round(v * 10000) / 10000
}

/**
 * 领料单明细 → 退料页的行模型。
 *
 * @param {any[]} lines `GET /px/mobilePick/returnDoc` 的 `领料明细`(带 已退数量)
 * @param {any[]} previous 刷新时按实际出库来源保留未提交的退料量，页面序号可能随出库增减而变化
 * @returns {any[]} 每行 { 行号, 编码, 名称, 规格, 单位, 批号, 已领, 已退, 可退, 本次退 }
 */
export function toReturnRows(lines, previous = []) {
  const pending = new Map(previous.filter((r) => r.来源行id && r.本次退 > 0)
    .map((r) => [returnSourceKey(r), r.本次退]))
  return (Array.isArray(lines) ? lines : []).map((l, i) => {
    const picked = round4(l?.数量)
    const returned = round4(l?.已退数量)
    const can = round4(Math.max(0, picked - returned))
    const row = {
      // 行号是**行标识**:2026-11-24 起同一物料可能有多行(不同 仓库/批号),不能再用物料编码当键
      行号: String(l?.行号 ?? i + 1),
      来源行id: String(l?.来源行id ?? '').trim(),
      领料单号: String(l?.领料单号 ?? '').trim(),
      编码: String(l?.编码 ?? '').trim(),
      名称: String(l?.名称 ?? '').trim(),
      原物料编号: String(l?.原物料编号 || '').trim(),
      原物料名称: String(l?.原物料名称 || '').trim(),
      规格: String(l?.规格 ?? '').trim(),
      单位: String(l?.单位 ?? '').trim(),
      仓库: String(l?.仓库 ?? '').trim(),
      仓库编码: String(l?.仓库编码 ?? '').trim(),
      批号: String(l?.批号 ?? '').trim(),
      已领: picked,
      已退: returned,
      可退: can,
      // 本次要退多少(扫到料解锁后填,「确认」写进来)
      本次退: 0,
    }
    const old = pending.get(returnSourceKey(row))
    if (old > 0 && old <= can) row.本次退 = old
    return row
  })
}

/** 行号只用于显示，刷新、扫码和提交均以原始出库来源匹配。 */
export function returnSourceKey(row) {
  return JSON.stringify([row.领料单号, row.来源行id, row.编码, row.仓库编码, row.仓库, row.批号])
}

/**
 * 确认一项:把数量写进该物料的明细行(覆盖,不是累加)。
 *
 * <p>与「生产领料」的写入、「混料」的确认同一语义:同一物料再确认一次以最后一次输入为准。
 * 数量必须 0 < qty ≤ 可退,超了不猜、直接拒(后端提交时也会再校一次)。
 *
 * <p>🔴 2026-11-24 用户口径「出库单和入库单要做到不同批次号和仓库是分开记录明细的」:
 * 领料单明细拆行后,**同一物料可能有多行**(每行一个 仓库+批号)。这里按行序(批号先进先出)
 * 把数量分摊到选定的来源上。只替换本次选定行的数量，保留其它批次已确认的退料。
 *
 * @param {any[]} rows {@link toReturnRows} 的结果(就地更新 本次退)
 * @param {{ code: string, qty: number, batch?: string, warehouse?: string, sources?: Set<string> }} p
 * @returns {{ ok: boolean, reason?: 'miss'|'no-qty'|'over', row?: any, index?: number }}
 */
export function applyReturn(rows, p) {
  const code = String(p?.code || '').trim()
  const qty = round4(p?.qty)
  if (!code) return { ok: false, reason: 'miss' }
  if (!(qty > 0)) return { ok: false, reason: 'no-qty' }
  const list = Array.isArray(rows) ? rows : []
  const batch = String(p?.batch || '').trim()
  const warehouse = String(p?.warehouse || '').trim()
  const targets = list.filter((r) => String(r?.编码 || '').trim() === code
    && (!batch || r.批号 === batch) && (!warehouse || r.仓库 === warehouse)
    && (!p.sources || p.sources.has(returnSourceKey(r))))
  if (!targets.length) return { ok: false, reason: 'miss' }
  const canAll = round4(targets.reduce((s, r) => s + round4(r.可退), 0))
  if (qty > round4(canAll)) return { ok: false, reason: 'over', row: targets[0], index: list.indexOf(targets[0]) }

  for (const r of targets) r.本次退 = 0
  let left = qty
  for (const r of targets) {
    if (left <= 0) break
    const take = round4(Math.min(left, round4(r.可退)))
    r.本次退 = take
    left = round4(left - take)
  }
  return { ok: true, row: targets[0], index: list.indexOf(targets[0]) }
}

/** 清空本次退料(全部行归 0) */
export function clearReturnQty(rows) {
  for (const r of Array.isArray(rows) ? rows : []) r.本次退 = 0
}

/**
 * 本次退料汇总 / 提交闸门判据。
 *
 * <p>与领料的「每行都有数量」**不同**:退料是**部分退**,没人规定每个料都要退。
 * 判据只有一条 —— 至少有一行填了数量(合计 > 0),否则提交一张空退料单毫无意义。
 *
 * @param {any[]} rows {@link toReturnRows} 的结果
 * @returns {{ total: number, done: number, totalQty: number, canTotal: number, ok: boolean, items: {code:string,qty:number}[] }}
 */
export function returnProgress(rows) {
  const arr = Array.isArray(rows) ? rows : []
  // 页面仍按物料计项，提交必须保留每笔实际选定的出库来源。空仓库或空批号也属于匹配条件。
  const items = []
  for (const r of arr) {
    const q = round4(r.本次退)
    if (q <= 0) continue
    const code = String(r.编码 || '').trim()
    items.push({ code, qty: q, 仓库: r.仓库, 仓库编码: r.仓库编码, 批号: r.批号,
      来源领料单号: r.领料单号, 来源行id: r.来源行id })
  }
  const totalQty = round4(items.reduce((s, x) => s + x.qty, 0))
  const canTotal = round4(arr.reduce((s, r) => s + round4(r.可退), 0))
  return {
    total: arr.length,
    done: new Set(items.map((x) => x.code)).size,
    totalQty,
    canTotal,
    ok: items.length > 0 && totalQty > 0,
    items,
  }
}
