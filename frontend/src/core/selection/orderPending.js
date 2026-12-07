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

/** 「已被生单占用」的悬浮说明:金蝶还欠多少 / 在途占了多少 / 是哪几张单 */
export function occupiedTip(row, tt) {
  const p = pendingOf(row)
  const parts = [
    `${tt('金蝶未入库')} ${p.un === null || p.un === undefined || p.un === '' ? '-' : p.un}`,
    `${tt('已生单未转ERP')} ${p.occ === null || p.occ === undefined || p.occ === '' ? 0 : p.occ}`,
  ]
  if (p.docs) parts.push(`${tt('占用单据')} ${p.docs}`)
  parts.push(tt('余量已被未转ERP的采购入库单占满，不能再收；先把这些单转ERP或作废'))
  return parts.join('；')
}
