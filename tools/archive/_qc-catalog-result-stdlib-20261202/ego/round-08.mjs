// 轮 08:服务端必填硬拦(绕过按钮直接调接口) + 库里该行状态不变
const task = await taskSpace('qc-catalog-result-20261202')
const page = task.page('p1')
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/QC_CATALOG', { timeout: 40000 })
await page.waitForTimeout(3500)

out.serverGuard = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const cfgRes = await fetch('/api/px/getPanelConfig?panelCode=QC_CATALOG&view=role', { headers: { Authorization: `Bearer ${token}` } })
  const cfgText = await cfgRes.text()
  let cfg = null
  try { cfg = JSON.parse(cfgText) } catch (e) { return { cfgHttp: cfgRes.status, cfgText: cfgText.slice(0, 200) } }
  const fields = [...((cfg?.data?.dataSchema?.fields) || []), ...(((cfg?.data?.detail?.tabs || [])[0]?.fields) || [])]
  const f = fields.find((x) => (x.name || x.label) === '是否合格' || x.label === '是否合格')

  // 取一行待检验(纸面第一行的 id 挂在 tr[data-row-id])
  const tr = document.querySelector('.cs-table tbody tr[data-row-id]')
  const rowId = tr ? Number(tr.getAttribute('data-row-id')) : null
  const docNo = (document.querySelector('.cs-toolbar-docno, .approval-docno') || {}).textContent || ''
  const body = {
    panelCode: 'QC_CATALOG',
    buttonName: '完成',
    formData: { id: rowId, 是否合格: '' },
    buttonParam: {},
    view: 'role',
  }
  const r = await fetch('/api/px/callButton', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })
  const text = await r.text()
  let json = null
  try { json = JSON.parse(text) } catch (e) { /* keep raw */ }
  return {
    rowId,
    fieldSpec: f ? { name: f.name, dataType: f.dataType, stdLib: f.stdLib, options: f.options, isNotNull: f.isNotNull } : null,
    http: r.status,
    body: json ? { success: json.success, code: json.code, msg: json.message || json.msg, data: json.data } : text.slice(0, 300),
  }
})
console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })
