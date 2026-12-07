// round-08: 查询弹窗结构 + 面板配置里的 queryFields
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4500)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((x) => (x.textContent || '').trim() === '查询定位')
  if (b) b.click()
})
await page.waitForTimeout(1200)
const st = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => x.offsetParent !== null)
  return {
    dialogs: document.querySelectorAll('.el-dialog').length,
    html: d ? d.innerHTML.slice(0, 2500) : '',
    itemCount: d ? d.querySelectorAll('.el-form-item').length : 0,
    rows: d ? d.querySelectorAll('.el-row').length : 0,
  }
})
out(st)
// 面板配置
const cfg = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || localStorage.getItem('token')
  const r = await fetch('/api/px/config?panelCode=QC_SELF_CATALOG', { headers: token ? { Authorization: 'Bearer ' + token } : {} })
  const j = await r.json().catch(() => null)
  const tp = j?.data?.metadata?.panelPageDto?.tablePages?.[0]
  return {
    status: r.status,
    keys: j?.data ? Object.keys(j.data) : null,
    queryFields: (tp?.queryFields || []).map((f) => f.dataName || f.code),
    gridCols: (tp?.gridTabs?.[0]?.columns || []).slice(0, 12),
    singleDoc: j?.data?.metadata?.singleDoc,
    detailFields: (j?.data?.detail?.tabs?.[0]?.fields || []).map((f) => f.dataName || f.code),
    header: (j?.data?.form?.fields || []).map((f) => f.dataName || f.code),
  }
})
out({ cfg })
task.finish({ keep: [] })
