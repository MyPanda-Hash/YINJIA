const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const get = async (url) => {
    const r = await page.fetch(url)
    let body = null
    try { body = JSON.parse(r.body) } catch { body = r.body }
    return { status: r.status, body }
  }
  const detail = await get('/api/px/puPrint/lines?docNo=' + encodeURIComponent('MP-TEST-LABEL-20261222-01'))
  const dialog = await get('/api/px/puLabel/dialog?orderNo=' + encodeURIComponent('PO-2026-11-0012'))
  const recs = await get('/api/px/puPrint/records?orderNo=' + encodeURIComponent('PO-2026-11-0012'))
  return { detail, dialog, recs }
})
console.log(JSON.stringify(out, null, 2).slice(0, 12000))
