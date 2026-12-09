// round-09:直读列表接口,核对 5232 的 结案/结案异常 字段;并测「无补工单的欠产行仍不能结案」
const task = await taskSpace('replenish-wo-20261209')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const post = async (url, body) => {
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify(body),
    })
    return { status: r.status, json: await r.json().catch(() => null) }
  }
  const list = await post('/api/px/workOrderList', { keyword: 'GD-2026-12-0017' })
  const rows = (list.json?.data || []).map((r) => ({
    工单号: r['工单号'], 行号: r['工单行号'], 需求: r['需求数量'], 入库: r['入库数量'],
    结案: r['结案'], 结案异常: r['结案异常'], 是否补工单: r['是否补工单'], 补工单来源: r['补工单来源'],
  }))
  // 负路径:4211(需求 9000 / 入库 0,没补工单)应被拦
  const neg = await post('/api/px/workOrderList/close', {
    结案: true, rows: [{ 公司代码: '0', 工单号: 'GD-2026-11-0010', 工单行号: 4, 批次号: '' }],
  })
  return { rows, neg }
})
console.log(JSON.stringify(out, null, 2))
