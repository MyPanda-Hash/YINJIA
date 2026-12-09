// 接口级验证(2026-12-15 第二轮):合单 → 一批送货单一起打材料码
const task = await taskSpace('supplier-delivery-batch-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/#/scm/supplierPrint', { timeout: 60000 })
await page.waitForTimeout(4000)
const out = await page.evaluate(async () => {
  const API = '/api'
  const tk = localStorage.getItem('mes_token')
  const H = { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }
  const call = async (url, opt = {}) => {
    const r = await fetch(API + url, { ...opt, headers: H })
    const txt = await r.text()
    try { return { status: r.status, body: JSON.parse(txt) } } catch { return { status: r.status, body: txt.slice(0, 200) } }
  }
  const merged = await call('/px/puPrint/merged', { method: 'POST', body: JSON.stringify({ orders: [
    { orderNo: 'YJ-20261012-09', lines: [{ 采购订单行id: 4834, 打印数量: 500 }] },
    { orderNo: 'YJ-20260930-02', lines: [{ 采购订单行id: 4904, 打印数量: 300 }] },
  ] }) })
  const docNos = merged.body?.data?.['单据编号s'] || []
  const labels = await call('/supplier/portal/deliveryNote/labels', { method: 'POST', body: JSON.stringify({
    docNos, prodDate: '2026-12-15', lines: [
      { 送货单号: docNos[0], 采购订单行id: 4834, 每箱数量: 50 },
      { 送货单号: docNos[1], 采购订单行id: 4904, 每箱数量: 60 },
    ] }) })
  const again = await call('/supplier/portal/deliveryNote/labels', { method: 'POST', body: JSON.stringify({
    docNos, prodDate: '2026-12-15', lines: [{ 送货单号: docNos[0], 采购订单行id: 4834, 每箱数量: 50 }] }) })
  return { mergedStatus: merged.status, docNos, mergedMsg: merged.body?.message,
    labelsStatus: labels.status, labelDocs: labels.body?.data?.['单据编号列表'], labelMsg: labels.body?.message,
    againStatus: again.status, againMsg: again.body?.message,
    lines: (labels.body?.data?.lines || []).map((l) => l['来源送货单号'] + '|' + l['批次号'] + '|' + l['打印数量'] + '|' + l['每箱数量']) }
})
console.log(JSON.stringify(out, null, 2))
