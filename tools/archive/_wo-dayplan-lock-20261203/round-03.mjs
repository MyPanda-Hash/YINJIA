const task = await taskSpace('wol-dayplan-lock-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.waitForTimeout(5000)

const info = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const list = await (await fetch('/api/px/workOrderList', { method: 'POST', headers: h, body: JSON.stringify({ 日期从: '2026-10-01', 日期到: '2026-12-03' }) })).json()
  const rows = (list.data || []).map((r) => ({ 行id: r.行id, 工单号: r.工单号, 工序: r.当前工序 }))
  const ids = rows.map((r) => r.行id).filter((x) => x != null)
  const dp = await (await fetch('/api/px/scheduleBoard/dayPlan/data', { method: 'POST', headers: h, body: JSON.stringify({ 行id列表: ids }) })).json()
  const d = dp.data || {}
  const today = d['今天']
  const locked = []   // 历史 + 有报工
  const short = []    // 历史 + 原计划>0 + 无报工(欠产格,应仍可编辑)
  for (const p of d['行'] || []) {
    const row = rows.find((x) => String(x.行id) === String(p['行id']))
    if (!row) continue
    const actual = p['日报工'] || {}
    const base = p['原计划'] || {}
    for (const [date, qty] of Object.entries(actual)) {
      if (date >= '2026-11-01' && date < today && Number(qty) > 0) {
        locked.push({ 工单号: row.工单号, 行id: row.行id, 工序: p['工序'], 日期: date, 报工: qty, 原计划: base[date] })
      }
    }
    for (const [date, qty] of Object.entries(base)) {
      if (date >= '2026-11-01' && date < today && Number(qty) > 0 && !(Number(actual[date] || 0) > 0)) {
        short.push({ 工单号: row.工单号, 行id: row.行id, 工序: p['工序'], 日期: date, 原计划: qty })
      }
    }
  }
  return { today, lockedCount: locked.length, locked: locked.slice(0, 8), shortCount: short.length, short: short.slice(0, 8) }
})
console.log(JSON.stringify(info, null, 2))
await task.finish({ keep: [] })
