const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
const keys = await page.evaluate(() => Object.keys(localStorage).map((k) => ({ k, v: (localStorage.getItem(k) || '').slice(0, 120) })))
console.log('localStorage=', JSON.stringify(keys, null, 2))
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('token') || localStorage.getItem('mes_token') || Object.keys(localStorage).map((k) => localStorage.getItem(k)).find((v) => v && v.startsWith('eyJ'))
  const get = async (url) => {
    const r = await fetch(url, { headers: token ? { Authorization: 'Bearer ' + token } : {} })
    const t = await r.text()
    let body; try { body = JSON.parse(t) } catch { body = t }
    return { status: r.status, body }
  }
  return {
    detail: await get('/api/px/puPrint/lines?docNo=' + encodeURIComponent('MP-TEST-LABEL-20261222-01')),
    dialog: await get('/api/px/puLabel/dialog?orderNo=' + encodeURIComponent('PO-2026-11-0012')),
  }
})
console.log(JSON.stringify(out, null, 2).slice(0, 12000))
