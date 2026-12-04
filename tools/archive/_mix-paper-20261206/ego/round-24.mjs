// round-24.mjs — 收尾自检:演示数据回到原样(清单版本 V0001),扫码混料取数正常
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const j = async (url) => {
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } })
    return { status: r.status, json: JSON.parse(await r.text()) }
  }
  const task1 = await j('/api/px/mix/task?orderNo=GD-2026-11-0007&lineNo=5')
  const docs = await j('/api/px/mix/records?pageNo=1&pageSize=5')
  return {
    task: { status: task1.status, 配方版本号: task1.json?.data?.配方版本号, 明细数: (task1.json?.data?.明细 || []).length },
    recordDocs: (docs.json?.list || []).map((d) => ({ 单据编号: d['单据编号'], 产品名称: d['产品名称'], 行数: d['行数'] })),
  }
})
console.log(JSON.stringify(out, null, 2))
