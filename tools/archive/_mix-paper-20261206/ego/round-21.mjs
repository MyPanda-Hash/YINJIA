// round-21.mjs — 覆盖更新验证:源单版本号 V0009 → V0010,再 resync
//   · 同一张清单(MIX-2026-12-0001)版本号变 V0010、**不增生**
//   · 扫码混料 /px/mix/task 的「配方版本号」跟着变
//   · 再把清单表头版本号清空(模拟改造前的老清单)→ 走 MixBomService 的来源单兜底,仍应取到 V0010
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(500)

const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const api = async (url, opt = {}) => {
    const r = await fetch(url, {
      method: opt.method || 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    })
    return { status: r.status, json: JSON.parse(await r.text()) }
  }
  const resync = await api('/api/px/procBom/resync', { method: 'POST', body: {} })
  const taskAfter = await api('/api/px/mix/task?orderNo=GD-MIXTEST-1206&lineNo=1')
  return {
    resyncSinter: (resync.json?.data?.烧结 || []).map((r) => ({
      单据编号: r['单据编号'], 结果: r['结果'], 目标清单号: r['目标清单号'], 写入行数: r['写入行数'],
    })),
    配方版本号_after: taskAfter.json?.data?.配方版本号,
  }
})
console.log(JSON.stringify(out, null, 2))
