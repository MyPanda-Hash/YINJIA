// 统计**服务器**上销售出库单(SALE_OUT)的明细规模,判断出货单(12 行/张)能否满足
// 走的是与面板同一条接口:POST /api/px/queryFormDataList(响应里带 detail.items 明细)
const BASE = 'http://36.140.66.163:8090'
const PAGE_SIZE = 500

const login = await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}).then((r) => r.json())
const token = login?.data?.token
if (!token) throw new Error('login failed')
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }

const docs = []
let total = null
for (let page = 1; page <= 40; page++) {
  const res = await fetch(BASE + '/api/px/queryFormDataList', {
    method: 'POST', headers: H,
    body: JSON.stringify({ panelCode: 'SALE_OUT', pageNo: page, pageSize: PAGE_SIZE, keyword: '' }),
  }).then((r) => r.json())
  const d = res?.data || {}
  if (total === null) total = d.totalSize ?? null
  const list = d.list || []
  for (const row of list) {
    const items = row?.detail?.items || []
    docs.push({
      no: row['单据编号'],
      date: String(row['单据日期'] ?? '').slice(0, 10),
      customer: row['客户'],
      lines: items,
    })
  }
  if (!list.length || docs.length >= (total ?? 0)) break
}

// 与 shipNote.js 同口径:合并键 = 存货编码(空则名称) + 计量单位 + 是否赠品
const isGift = (it) => {
  const flag = String(it['是否赠品'] ?? '').toLowerCase()
  if (['true', '1', '是', 'y', 'yes'].includes(flag)) return true
  const seq = String(it['销售订单行号'] ?? it['源单行号'] ?? '').trim()
  if (!seq) return false
  const n = Number(seq)
  return Number.isFinite(n) && n === 0
}
const paperRows = (items) => {
  const keys = new Set()
  for (const it of items) {
    const code = String(it['存货编码'] ?? '').trim()
    const name = String(it['存货名称'] ?? '').trim()
    if (!code && !name) continue
    const unit = String(it['计量单位'] ?? '').trim()
    keys.add((code || name) + '\u0001' + unit + (isGift(it) ? '\u0001g' : ''))
  }
  return keys.size
}

const rows = docs.map((d) => ({ no: d.no, date: d.date, customer: d.customer, raw: d.lines.length, merged: paperRows(d.lines) }))
const sortedRaw = [...rows].sort((a, b) => b.raw - a.raw)
const sortedMerged = [...rows].sort((a, b) => b.merged - a.merged)
const bucket = (n) => (n <= 0 ? '0' : n <= 5 ? '1-5' : n <= 10 ? '6-10' : n <= 12 ? '11-12' : n <= 20 ? '13-20' : n <= 30 ? '21-30' : '>30')
const dist = {}
for (const r of rows) dist[bucket(r.merged)] = (dist[bucket(r.merged)] || 0) + 1
const distRaw = {}
for (const r of rows) distRaw[bucket(r.raw)] = (distRaw[bucket(r.raw)] || 0) + 1

const giftDocs = rows.filter((r) => docs.find((d) => d.no === r.no).lines.some(isGift)).length

console.log(JSON.stringify({
  totalDocsFromApi: total,
  docsFetched: docs.length,
  rawLines: { max: sortedRaw[0]?.raw ?? 0, p99: sortedRaw[Math.floor(sortedRaw.length * 0.01)]?.raw ?? 0, avg: +(rows.reduce((s, r) => s + r.raw, 0) / rows.length).toFixed(2) },
  paperRows: { max: sortedMerged[0]?.merged ?? 0, avg: +(rows.reduce((s, r) => s + r.merged, 0) / rows.length).toFixed(2) },
  docsOver12: rows.filter((r) => r.merged > 12).length,
  docsOver10: rows.filter((r) => r.merged > 10).length,
  distByPaperRows: dist,
  distByRawLines: distRaw,
  giftDocs,
  top10ByPaperRows: sortedMerged.slice(0, 10),
  top10ByRawLines: sortedRaw.slice(0, 10),
}, null, 2))
