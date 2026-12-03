// 轮 09:面板配置里 是否合格 字段规格(证明 yj_field.data_type=标准库 已下发 stdLib+options)
const task = await taskSpace('qc-catalog-result-20261202')
const page = task.page('p1')
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/QC_CATALOG', { timeout: 40000 })
await page.waitForTimeout(3000)
out.probe = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const r = await fetch('/api/px/getPanelConfig?panelCode=QC_CATALOG&view=role', { headers: { Authorization: `Bearer ${token}` } })
  const j = await r.json()
  const d = j.data || j
  const found = []
  const seen = new Set()
  const walk = (node, path) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return
    seen.add(node)
    if (Array.isArray(node)) { node.forEach((v, i) => walk(v, `${path}[${i}]`)); return }
    const label = node.label || node.dataName || node.name || ''
    if (String(label) === '是否合格') {
      found.push({ path, dataName: node.dataName, label: node.label, dataType: node.dataType, stdLib: node.stdLib, options: node.options, isNotNull: node.isNotNull })
    }
    for (const k of Object.keys(node)) {
      if (k === 'rows' || k === 'items' || k === 'data') continue
      walk(node[k], `${path}.${k}`)
    }
  }
  walk(d, 'cfg')
  return { http: r.status, topKeys: Object.keys(d || {}), found }
})
console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })
