const task = await taskSpace('rail-sort-inspect')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || ''
  const q = async (panelCode, condition) => {
    const r = await fetch('/api/px/queryFormDataList', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({ panelCode, pageNo: 1, pageSize: 5, condition }) })
    const j = await r.json().catch(() => ({}))
    return { total: j.data?.totalSize, msg: j.message }
  }
  return { QC_PROC_INSP_all: await q('QC_PROC_INSP', {}), QC_ASM_INSP_all: await q('QC_ASM_INSP', {}), QC_FIRST_all: await q('QC_FIRST_INSP', {}) }
})
console.log(JSON.stringify(out, null, 2))
