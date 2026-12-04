const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const origin = localStorage.getItem('mes_api_origin') || ''
  const call = async (url) => {
    const r = await fetch(origin + url, { headers: { Authorization: 'Bearer ' + token } })
    const j = await r.json()
    return j
  }
  const desc = await call('/api/px/getFormDescriptor?panelCode=QC_BHC&code=BHC-2026-11-0001')
  const d = desc && (desc.data || desc)
  const keys = d ? Object.keys(d.form || d.head || d) : []
  const flat = d && (d.form || d.head || d)
  return {
    origin,
    topKeys: d ? Object.keys(d) : null,
    hasOther: flat ? Object.prototype.hasOwnProperty.call(flat, '其他意见') : null,
    otherValue: flat ? flat['其他意见'] : null,
    keysSample: keys.slice(0, 60),
  }
})
console.log(JSON.stringify(out, null, 2))
