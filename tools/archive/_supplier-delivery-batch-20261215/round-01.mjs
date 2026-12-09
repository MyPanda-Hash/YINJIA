const API = 'http://127.0.0.1:8090/api'
const tk = localStorage.getItem('mes_token')
const H = { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }
const call = async (url, opt = {}) => {
  const r = await fetch(API + url, { ...opt, headers: H })
  const txt = await r.text()
  try { return { status: r.status, body: JSON.parse(txt) } } catch { return { status: r.status, body: txt.slice(0, 300) } }
}
const merged = await call('/px/puPrint/merged', { method: 'POST', body: JSON.stringify({ orders: [
  { orderNo: 'YJ-20261012-09', lines: [{ 采购订单行id: 4834, 打印数量: 500 }] },
  { orderNo: 'YJ-20260930-02', lines: [{ 采购订单行id: 4904, 打印数量: 300 }] },
] }) })
const docNos = merged.body?.data?.['单据编号s'] || []
console.log('MERGED', merged.status, JSON.stringify(docNos))
const labels = await call('/supplier/portal/deliveryNote/labels', { method: 'POST', body: JSON.stringify({
  docNos,
  prodDate: '2026-12-15',
  lines: [
    { 送货单号: docNos[0], 采购订单行id: 4834, 每箱数量: 50 },
    { 送货单号: docNos[1], 采购订单行id: 4904, 每箱数量: 60 },
  ],
}) })
console.log('LABELS', labels.status, JSON.stringify(labels.body?.data?.['单据编号列表'] || labels.body).slice(0, 300))
const again = await call('/supplier/portal/deliveryNote/labels', { method: 'POST', body: JSON.stringify({
  docNos, prodDate: '2026-12-15', lines: [{ 送货单号: docNos[0], 采购订单行id: 4834, 每箱数量: 50 }],
}) })
console.log('AGAIN', again.status, JSON.stringify(again.body?.message || '').slice(0, 160))
