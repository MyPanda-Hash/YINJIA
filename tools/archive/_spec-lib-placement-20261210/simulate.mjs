/**
 * 只读对照:同一份数据、同一次勾选,「修之前」与「修之后」的落位结果。
 *
 *   node tools/archive/_spec-lib-placement-20261210/simulate.mjs
 *
 * 修之前那段 = 2026-12-10 之前的 RecordSheetPanels.placeLibRows 原样抄录
 * (填空行替换元素对象 + Math.max(0, indexOf) 把 -1 夹成 0 ⇒ 第二个勾选项飞到表头)。
 * 修之后 = 直接引用现役 `frontend/src/core/panel/libPlacement.js`。
 */
import { placePickedRows } from '../../../frontend/src/core/panel/libPlacement.js'

// ── 修之前:原样抄录(仅用于对照,不要改它) ─────────────────────────────────────
function oldPlaceLibRows(arr, rows, at, newRows, trace) {
  const blankRow = (r) => !String(r['检验项目'] ?? '').trim()
    && !String(r['检验子项'] ?? '').trim()
    && !String(r['检验要求'] ?? '').trim()
  const validAt = Number.isFinite(at) && at >= 0 && at < rows.length
  const slots = []
  if (validAt) {
    for (let i = at; i >= 0; i--) {
      const idx = arr.indexOf(rows[i])
      if (idx >= 0 && blankRow(rows[i])) slots.push(idx)
    }
    slots.reverse()
  }
  let k = 0
  for (; k < newRows.length && k < slots.length; k++) {
    arr[slots[k]] = { ...arr[slots[k]], ...newRows[k] }
  }
  const rest = newRows.slice(k)
  if (rest.length) {
    const pos = validAt ? Math.max(0, arr.indexOf(rows[at])) : arr.length
    if (trace) trace.push(`rest 落点: arr.indexOf(rows[at=${at}]) = ${arr.indexOf(rows[at])} ⇒ Math.max(0,·) = ${pos}`)
    arr.splice(pos < 0 ? arr.length : pos, 0, ...rest)
  }
  return arr
}

// ── 现场数据:第一张图 = 尺寸(4 行) + 重量(炭棒重量) + 一整行空白(序号 3) ──────────
const sheet = () => [
  { 检验项目: '尺寸', 检验子项: '*整体尺寸（复合内外PP棉、打端盖）' },
  { 检验项目: '尺寸', 检验子项: '整体尺寸（内外PP棉、打端盖）' },
  { 检验项目: '尺寸', 检验子项: '整体尺寸（内外PP棉、打端盖）' },
  { 检验项目: '尺寸', 检验子项: '*整体尺寸（复合内外PP棉、打端盖）' },
  { 检验项目: '重量', 检验子项: '炭棒重量', 检验要求: '47.5-49.2g' },
  { 检验项目: '', 检验子项: '', 检验要求: '' },   // 序号 3 = 用户光标/落点
]
const pick = (g, s) => ({ 检验项目: g, 检验子项: s })
const TWO = [
  pick('除铅性能测试(PH8.5&6.5)', '除铅寿命'),
  pick('重量', '出货重量'),
]
const show = (r) => (r['检验项目'] || '(空行)') + (r['检验子项'] ? '·' + r['检验子项'] : '')

function run(label, fn, newRows) {
  const arr = sheet()
  const trace = []
  fn(arr, arr.slice(), 5, newRows.map((r) => ({ ...r })), trace)
  console.log(`\n== ${label} ==`)
  arr.forEach((r, i) => console.log(`  ${i}: ${show(r)}`))
  trace.forEach((t) => console.log('  ' + t))
}

run('修之前:勾 2 项「除铅 + 出货重量」,落点 = 序号 3 的空白行', oldPlaceLibRows, TWO)
run('修之后:同数据同勾选', (arr, rows, at, nr) => placePickedRows(arr, rows, at, nr), TWO)
run('修之前:只勾 1 项「出货重量」(第一张图的情形)', oldPlaceLibRows, [TWO[1]])
run('修之后:只勾 1 项', (arr, rows, at, nr) => placePickedRows(arr, rows, at, nr), [TWO[1]])
