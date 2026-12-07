const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const r = await fetch('/api/px/queryFormDataList', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ panelCode: 'QC_TC_IN', condition: {}, pageNo: 1, pageSize: 50 }),
  })
  const body = await r.json().catch(() => ({}))
  return {
    status: r.status,
    code: body.code,
    message: body.message,
    totalSize: body.totalSize,
    rows: (body.list || []).map((x) => ({ 编号: x['编号'], 状态: x['单据状态'], 日期: x['特采理由日期'] })),
    locale: localStorage.getItem('mes_locale'),
    factory: localStorage.getItem('mes_factory') || localStorage.getItem('loginFactory'),
  }
})
console.log(JSON.stringify(out, null, 2))
