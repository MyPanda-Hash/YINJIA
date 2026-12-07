const task = await taskSpace('wol-dayplan-lock-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.waitForTimeout(5000)

const info = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const list = await (await fetch('/api/px/workOrderList', { method: 'POST', headers: h, body: JSON.stringify({ 日期从: '2026-10-01', 日期到: '2026-12-03' }) })).json()
  const rows = (list.data || []).map((r) => ({ 行id: r.行id, 工单号: r.工单号, 工序: r.当前工序, 生产状态: r.生产状态 }))
  const ids = rows.map((r) => r.行id).filter((x) => x != null).slice(0, 60)
  const dp = await (await fetch('/api/px/scheduleBoard/dayPlan/data', { method: 'POST', headers: h, body: JSON.stringify({ 行id列表: ids }) })).json()
  const d = dp.data || {}
  const today = d['今天']
  const out = []
  for (const p of d['行'] || []) {
    const actual = p['日报工'] || {}
    for (const [date, qty] of Object.entries(actual)) {
      if (Number(qty) > 0) {
        const row = rows.find((x) => String(x.行id) === String(p['行id']))
        out.push({ 行id: p['行id'], 工单号: row ? row.工单号 : '', 工序: p['工序'], 日期: date, 报工: qty, 历史: date < today, 原计划: (p['原计划'] || {})[date], 日计划: (p['日计划'] || {})[date] })
      }
    }
  }
  return { today, count: out.length, items: out.slice(0, 20) }
})
console.log(JSON.stringify(info, null, 2))
await task.finish({ keep: [] })
