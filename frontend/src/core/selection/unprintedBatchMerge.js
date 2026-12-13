/**
 * 「未打印量」与「已打印批次」撞在同一订单行时该怎么落行长 —— 检测器(纯函数,便于 node --test 单测)。
 *
 * <p>用户口径(2026-12-16):
 * <blockquote>
 *   「未打印量不是自动生号提示与打印的不一样,而是**询问合并还是重新取号**」
 * </blockquote>
 *
 * <p>背景(2026-12-16 起的分批送料口径):批次号落在**明细行**上,一张单可以带多个号。
 * 同一采购订单行里,「已打印的几批」(材料码隔离行,行键 `单号#行id@打印行id`,号 = 标签上的号)
 * 与「原行的未打印量」(行键 `单号#行id`,还没有号)是两回事:
 *
 * <ul>
 *   <li><b>合并</b> —— 未打印量并进**已打印那一行**,数量相加、沿用标签上的号
 *       (老口径 2026-10-04 一直是这么合的:400 = 350 已打印 + 50 未打印);</li>
 *   <li><b>另取新号</b> —— 未打印量**单独一行**,按「物料 + 当天」现取一个新号
 *       (实物上没贴标签,本来就该是新的一批)。</li>
 * </ul>
 *
 * <p>这两者取舍只有现场知道(货到底是不是同一批到货),所以**不许系统替用户决定**:
 * 本模块只负责把「需要问的行」找出来,弹窗里问过之后再按用户选择提交
 * (`mergeUnprintedKeys` → 后端 `PushGenerateHandler.applyUnprintedMerge`)。
 *
 * <p>⚠ 只有「该订单行本次勾到的已打印号**恰好一个**」才允许合并;勾了几个号的属于
 * {@link unprintedMergeChoices} 的 `multi`,无处可并 ⇒ 只能另取新号(界面只提示,不给合并按钮)。
 */

/** 隔离行(已打印)的行键判据:含 `@`(与后端 PushGenerateHandler.isIsolatedKey 同口径) */
export function isIsolatedLine(lineKey) {
  return String(lineKey || '').indexOf('@') > 0
}

/** 行键 → 所属订单行键(去掉 `@...`,与后端 orderKeyOf 同口径) */
export function orderKeyOf(lineKey) {
  const s = String(lineKey || '')
  const i = s.indexOf('@')
  return i < 0 ? s : s.slice(0, i)
}

/**
 * 找出「未打印量与已打印批号撞在同一条订单行」的情况。
 *
 * @param {Array}  lines      该对话框里的**全部**行(未打印层 + 已打印隔离行混在一起也认,按 `@` 区分)
 * @param {Set|Array} picked  勾选的行键(Set 或 lineKey 数组;两层都要传进来)
 * @param {object} qtyOf      本次数量:{ [lineKey]: number }(0 = 本次不送,不算冲突)
 * @returns {{single: Array, multi: Array}} single = 可以合并(该行只勾到一个已打印号);
 *          multi = 该行勾到多个已打印号(合并无从谈起,只能另取新号)。
 *          每项 = {orderKey, lineKey, 行号, 物料编码, qty, batch}(multi 额外带 batches 数组)
 */
export function unprintedMergeChoices(lines = [], picked = [], qtyOf = {}) {
  const keys = picked instanceof Set
    ? picked
    : new Set((picked || []).map((r) => (typeof r === 'string' ? r : r && r.lineKey)).filter(Boolean))
  const rows = Array.isArray(lines) ? lines : []
  const sent = (key) => {
    const q = Number(qtyOf?.[key] ?? 0)
    return Number.isFinite(q) && q > 0
  }

  // 本次真正会被生单的已打印行:该订单行 → 勾到的号(去重;一个订单行可能有 -01/-02/-03)
  const batchesByOrder = new Map()
  for (const r of rows) {
    const key = r && r.lineKey
    if (!key || !keys.has(key) || !sent(key)) continue
    if (!isIsolatedLine(key)) continue
    const batch = String(r['批次号'] || '').trim()
    if (!batch) continue
    const ok = orderKeyOf(key)
    if (!batchesByOrder.has(ok)) batchesByOrder.set(ok, new Set())
    batchesByOrder.get(ok).add(batch)
  }
  if (!batchesByOrder.size) return { single: [], multi: [] }

  const single = []
  const multi = []
  for (const r of rows) {
    const key = r && r.lineKey
    if (!key || !keys.has(key) || !sent(key)) continue
    if (isIsolatedLine(key)) continue                       // 已打印行本身不提冲突
    const ok = orderKeyOf(key)
    const batches = batchesByOrder.get(ok)
    if (!batches || !batches.size) continue                 // 该订单行没有勾已打印行 ⇒ 不冲突
    const item = {
      orderKey: ok,
      lineKey: key,
      行号: r['行号'] ?? '',
      物料编码: r['物料编码'] ?? r['存货编码'] ?? '',
      qty: Number(qtyOf?.[key] ?? 0),
      batch: [...batches][0],
    }
    if (batches.size === 1) single.push(item)
    else multi.push({ ...item, batches: [...batches] })
  }
  return { single, multi }
}
