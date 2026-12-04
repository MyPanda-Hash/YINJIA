// round-22.mjs — 兜底验证:把清单表头版本号清空(模拟 2026-12-06 之前同步的老清单),
//   MixBomService 应按「来源单号」回查源烧结单补出 V0010(扫码混料不再空着)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(300)
const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const r = await fetch('/api/px/mix/task?orderNo=GD-MIXTEST-1206&lineNo=1', {
    headers: { Authorization: 'Bearer ' + token },
  })
  const j = JSON.parse(await r.text())
  return { status: r.status, 配方版本号: j?.data?.配方版本号, 明细数: (j?.data?.明细 || []).length }
})
console.log(JSON.stringify(out, null, 2))
