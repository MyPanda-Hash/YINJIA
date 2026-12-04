const task = await taskSpace('rail-sort-inspect')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || ''
  const q = async (tab) => {
    const r = await fetch('/api/px/queryFormDataList', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({ panelCode: 'QC_FIRST_INSP', pageNo: 1, pageSize: 5, condition: { _statusTab: tab } }) })
    const j = await r.json().catch(() => ({}))
    return { tab, total: j.data?.totalSize, 状态: (j.data?.list || []).map((d) => d['单据状态']) }
  }
  return { todo: await q('todo'), done: await q('done'), all: await q('all') }
})
console.log(JSON.stringify(out, null, 2))
