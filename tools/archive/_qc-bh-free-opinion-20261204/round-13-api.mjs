const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const origin = localStorage.getItem('mes_api_origin') || ''
  const r = await fetch(origin + '/api/px/getFormDescriptor?panelCode=QC_BHC&code=BHC-2026-11-0001', { headers: { Authorization: 'Bearer ' + token } })
  const j = await r.json()
  const d = j.data || j
  const row = d.data || {}
  const meta = d.meta || {}
  const allFields = []
  JSON.stringify(meta, (k, v) => { if (Array.isArray(v)) for (const it of v) if (it && (it.label || it.col_name || it.dataName)) allFields.push(it.label || it.col_name || it.dataName); return v })
  return {
    rowHasOther: Object.prototype.hasOwnProperty.call(row, '其他意见'),
    otherValue: row['其他意见'] ?? null,
    rowKeys: Object.keys(row),
    metaFieldHasOther: allFields.includes('其他意见'),
    metaKeys: Object.keys(meta),
  }
})
console.log(JSON.stringify(out, null, 2))
