/**
 * 生单候选行上的「金蝶未入库 / 在途占用」判定(2026-12-12)。
 *
 * 背景:金蝶的采购订单行 `un_out_qty` 只扣**已经建进金蝶**的入库单(含暂存),
 * 不扣 MES 里生成了但还没转ERP 的采购入库单。后端 `OrderLinePending` 把在途量算出来,
 * 以 `在途占用数量 / 可用数量 / 占用单据 / 占用满` 四个键带回,前端统一按本文件判定。
 *
 * 口径:
 * - `已完成`   = 金蝶未入库 ≤ 0(金蝶侧收满)—— 保持金蝶口径不变;
 * - `占用满`   = 金蝶还欠,但余量已被未转ERP 的在途单吃光 —— 同样不可再生单,
 *                但界面要写成「已被生单占用」,别和金蝶收满混为一谈。
 */

/** 取这一行的占用信息(兼容 MergePickDocsDialog 的 row.__line 包装) */
export function pendingOf(row) {
  const l = (row && row.__line) || row || {}
  return {
    done: !!l.已完成,
    occupied: !!l.占用满,
    un: l['金蝶未入库数量'],
    occ: l['在途占用数量'],
    avail: l['可用数量'],
    docs: l.占用单据 || '',
  }
}

/** 该行能不能再生单:金蝶收满 或 余量被在途单占满,都不行 */
export function blockedByPending(row) {
  const p = pendingOf(row)
  return p.done || p.occupied
}

/**
 * 「占用数量」列的值(**数值**,取不到才给 0)。
 *
 * 2026-12-12 客户口径:生单界面上要能直接看见「这行的余量被谁压着」——
 * 只写「全部占用」标签看不出来占了多少(占用 6000 和占用 3000 的补救办法不一样)。
 * 后端 `OrderLinePending.apply` 恒给 `在途占用数量`(没有占用=0),但非采购订单链路整列不出现,
 * 所以这里返回数值,由调用方决定要不要显示「-」(见 {@link occupiedQtyText}).
 */
export function occupiedQtyOf(row) {
  const p = pendingOf(row)
  if (p.occ === null || p.occ === undefined || String(p.occ).trim() === '') return 0
  const v = Number(p.occ)
  return Number.isFinite(v) ? v : 0
}

/** 「占用数量」列的显示文本:0 显示成 `-`(否则一屏全是 0,看不出重点) */
export function occupiedQtyText(row) {
  const v = occupiedQtyOf(row)
  return v > 0.000001 ? String(v) : '-'
}

/**
 * 占用单据 → 单号数组。后端 `占用单据` 是**逗号分隔**的一串(见 OrderLinePending.Occ.docs
 * 与 PushGenerateHandler 的 `String.join(",")`),这里顺手容错中文逗号/顿号/分号/空白。
 */
export function occupiedDocsOf(row) {
  const p = pendingOf(row)
  return String(p.docs || '')
    .split(/[,，、;；\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * 占用单据的单号 → 该单所在面板 code(双击占用单据跳转用)。
 *
 * 单号前缀是各面板自己的取号规则(见 BatchService / 号池 s_allno),占用里只会出现两类:
 *   · `PI-…` 采购入库单(PURCHASE_IN)—— ①「入库未转ERP」那一段;
 *   · `SL-…` 送料暂收单(QC_RECV)  —— ②「暂收未生入库」那一段。
 * 认不出的前缀返回空串,调用方据此只提示不跳(绝不猜面板把用户送到错页面)。
 */
export function occupiedDocPanel(docNo) {
  const s = String(docNo || '').trim().toUpperCase()
  if (!s) return ''
  if (s.startsWith('PI-')) return 'PURCHASE_IN'
  if (s.startsWith('SL-')) return 'QC_RECV'
  return ''
}

/** 「已被生单占用」的悬浮说明:金蝶还欠多少 / 在途占了多少 / 是哪几张单 */
export function occupiedTip(row, tt) {
  const p = pendingOf(row)
  const parts = [
    `${tt('金蝶未入库')} ${p.un === null || p.un === undefined || p.un === '' ? '-' : p.un}`,
    `${tt('已生单未转ERP')} ${p.occ === null || p.occ === undefined || p.occ === '' ? 0 : p.occ}`,
  ]
  if (p.docs) parts.push(`${tt('占用单据')} ${p.docs}`)
  if (p.occupied) parts.push(tt('余量已被未转ERP的采购入库单占满，不能再收；先把这些单转ERP或作废'))
  return parts.join('；')
}
