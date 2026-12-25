import { isSampleStockGrant } from '../core/views/sampleStock.js'

/** 组内动作列 = 成员行动作集的并集(保序去重);同组混合时不适用的格显示 — */
export function groupActs(g) {
  const seen = new Set()
  const out = []
  const separate = g.name === '手机扫码'
  for (const r of g.panels) {
    for (const [code, label] of r.actions || []) {
      if (isSampleStockGrant(code)) continue
      // 手机端同一个动作码可能代表不同操作，如扫码退料、扫码领走都用 pick。
      // 列按名称拆分，勾选和保存仍使用原动作码。
      const key = separate ? code + ':' + label : code
      if (!seen.has(key)) {
        seen.add(key)
        out.push({ code, label, key, separate })
      }
    }
  }
  return out
}
export function rowHasAct(row, { code, label, separate }) {
  return (row.actions || []).some((a) => a[0] === code && (!separate || a[1] === label))
}
