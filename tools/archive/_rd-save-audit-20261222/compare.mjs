/** 比较 prod/test 的 RD yj_field 差异并标注 test 缺少的字段 */
import { readFileSync } from 'node:fs'
const [prodTsv, testTsv] = process.argv.slice(2)
function load(path) {
  const map = new Map()
  for (const line of readFileSync(path, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line.trim()) continue
    const [panel, place, col, label, req, hid, vis] = line.split('\t')
    if (!map.has(panel)) map.set(panel, [])
    map.get(panel).push({ place, col, label, req, hid, vis })
  }
  return map
}
const prod = load(prodTsv), test = load(testTsv)
for (const [panel, rows] of [...prod.entries()].sort()) {
  const t = new Set((test.get(panel) || []).map(r => r.label))
  const missing = rows.filter(r => !t.has(r.label))
  const extra = (test.get(panel) || []).filter(r => !new Set(rows.map(x => x.label)).has(r.label))
  if (missing.length || extra.length) {
    console.log(`\n== ${panel} ==`)
    if (missing.length) console.log('  test 缺字段:', missing.map(r => `${r.col}(${r.label})[${r.place}]`).join(', '))
    if (extra.length) console.log('  test 多字段:', extra.map(r => `${r.col}(${r.label})[${r.place}]`).join(', '))
  }
}
