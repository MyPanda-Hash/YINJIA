// 再算一层:合并后**行高**——一个物料挂了多张订单时「订单编号」会折成两行(行高 9.7mm vs 5.5mm),
// 所以按「等效行数」评估(2 行字的行 ≈ 1.76 个单行)
const BASE = 'http://36.140.66.163:8090'
const PAGE_SIZE = 500
const login = await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}).then((r) => r.json())
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.data.token }

const isGift = (it) => {
  const f = String(it['是否赠品'] ?? '').toLowerCase()
  if (['true', '1', '是', 'y', 'yes'].includes(f)) return true
  const seq = String(it['销售订单行号'] ?? it['源单行号'] ?? '').trim()
  if (!seq) return false
  const n = Number(seq)
  return Number.isFinite(n) && n === 0
}

const docs = []
let total = null
for (let page = 1; page <= 40; page++) {
  const res = await fetch(BASE + '/api/px/queryFormDataList', {
    method: 'POST', headers: H,
    body: JSON.stringify({ panelCode: 'SALE_OUT', pageNo: page, pageSize: PAGE_SIZE, keyword: '' }),
  }).then((r) => r.json())
  const d = res?.data || {}
  if (total === null) total = d.totalSize ?? 0
  const list = d.list || []
  for (const row of list) docs.push({ no: row['单据编号'], date: String(row['单据日期'] ?? '').slice(0, 10), items: row?.detail?.items || [] })
  if (!list.length || docs.length >= total) break
}

const stat = (items) => {
  const byKey = new Map()
  for (const it of items) {
    const code = String(it['存货编码'] ?? '').trim()
    const name = String(it['存货名称'] ?? '').trim()
    if (!code && !name) continue
    const k = (code || name) + '\u0001' + String(it['计量单位'] ?? '').trim() + (isGift(it) ? '\u0001g' : '')
    if (!byKey.has(k)) byKey.set(k, new Set())
    const o = String(it['源单编号'] ?? '').trim()
    if (o) byKey.get(k).add(o)
  }
  let multi = 0
  for (const orders of byKey.values()) if (orders.size > 1) multi++
  const rows = byKey.size
  return { rows, multi, eff: +(rows + multi * 0.76).toFixed(2) }
}

const all = docs.map((d) => ({ no: d.no, date: d.date, ...stat(d.items) }))
all.sort((a, b) => b.rows - a.rows || b.eff - a.eff)
const maxRows = all[0].rows
const maxEff = [...all].sort((a, b) => b.eff - a.eff)[0]
console.log(JSON.stringify({
  docs: docs.length,
  maxRows,
  maxEffectiveLines: maxEff,
  docsOver12Rows: all.filter((d) => d.rows > 12).length,
  docsOver12Eff: all.filter((d) => d.eff > 12).length,
  docsWithMultiOrderRow: all.filter((d) => d.multi > 0).length,
  top10: all.slice(0, 10),
}, null, 2))
