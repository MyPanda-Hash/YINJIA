// round-20.mjs — 混料物料清单「版本号」带入表头 + 覆盖更新 + 扫码混料带入(测试库端到端)
//   ① 造数:一张已归档的烧结工艺清单(MIXTEST-20261206-1,产品 C-99-99-tb,版本号 V0009,2 行配方表)
//   ② POST /api/px/procBom/resync(存量回填,管理员)= 归档入口的同一条 sync 代码路径
//   ③ 查混料物料清单:产品 C-99-99 的清单表头版本号是否 = V0009
//   ④ 把源单版本号改成 V0010 再 resync → 同一张清单被覆盖(V0010),清单不增生
//   ⑤ 查扫码混料取数 /px/mix/task:配方版本号是否 = V0010(这才是用户要的最终效果)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN', { timeout: 60000 })
await page.waitForTimeout(3000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const api = async (url, opt = {}) => {
    const r = await fetch(url, {
      method: opt.method || 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    })
    const text = await r.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* ignore */ }
    return { status: r.status, json, text: text.slice(0, 400) }
  }
  const resync = await api('/api/px/procBom/resync', { method: 'POST', body: {} })
  const bom = await api('/api/px/queryFormDataList?panelCode=MIX_BOM&pageNo=1&pageSize=20&keyword=' + encodeURIComponent('C-99-99'))
  const taskRes = await api('/api/px/mix/task?orderNo=GD-MIXTEST-1206&lineNo=1')
  return {
    resync: { status: resync.status, sinter: resync.json?.data?.烧结 || resync.text },
    bomRows: (bom.json?.data?.list || bom.json?.list || []).map((r) => ({
      单据编号: r['单据编号'], 产品编号: r['产品编号'], 版本号: r['版本号'],
      来源单号: r['来源单号'], 烧结类型: r['烧结类型'],
    })),
    task: {
      status: taskRes.status,
      配方版本号: taskRes.json?.data?.配方版本号,
      工单号: taskRes.json?.data?.工单号,
      明细数: (taskRes.json?.data?.明细 || []).length,
    },
  }
})
console.log(JSON.stringify(out, null, 2))
