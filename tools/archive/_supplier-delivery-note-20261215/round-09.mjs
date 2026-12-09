// round-09:直连接口排查(前端点按钮时到底报了什么)
const task = await taskSpace('supplier-delivery-note-20261215')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const tk = localStorage.getItem('mes_token')
  const headers = { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }
  const r = await fetch('/api/supplier/portal/deliveryNote/labels', {
    method: 'POST', headers,
    body: JSON.stringify({ docNo: 'MP-2026-12-0002', prodDate: '', lines: [{ 采购订单行id: 4826, 每箱数量: 100 }] }),
  })
  const t = await r.text()
  return { status: r.status, body: t.slice(0, 700) }
})
console.log(JSON.stringify(out, null, 2))
