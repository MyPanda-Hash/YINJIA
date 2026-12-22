const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const r = await fetch('/api/px/puPrint/reprint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ docNo: 'MP-TEST-LABEL-20261222-01', copies: 3 }),
  })
  const t = await r.text()
  let body; try { body = JSON.parse(t) } catch { body = t }
  return { status: r.status, body }
})
console.log(JSON.stringify(out, null, 2).slice(0, 4000))
