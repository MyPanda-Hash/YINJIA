const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const call = async (panelCode) => {
    const r = await fetch('/api/px/queryFormDataList', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ panelCode, condition: {}, pageNo: 1, pageSize: 5 }),
    })
    const b = await r.json().catch(() => ({}))
    return { panel: panelCode, status: r.status, code: b.code, msg: b.message, total: b.totalSize, n: (b.list || []).length,
      first: (b.list || [])[0] ? { 编号: b.list[0]['编号'], 状态: b.list[0]['单据状态'] } : null }
  }
  const res = []
  for (const p of ['QC_TC_IN', 'QC_INSP', 'QC_RECV', 'QC_BHG']) res.push(await call(p))
  return res
})
console.log(JSON.stringify(out, null, 2))
