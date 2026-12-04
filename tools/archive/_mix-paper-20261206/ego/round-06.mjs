// round-06.mjs — 后端「提交带工艺参数」取证(测试库):
//   ① 造好的草稿(GD-2026-11-0007#5, 2 个物料已确认)走 /px/mix/save,带上开始/结束时间/转速/物料水分
//   ② 立刻取 /px/mix/doc,核对 纸面 那 11 格(配方版本号 / 开始 / 结束 / 转速 / 配料批次号 / 物料水分 / 配料人 / 确认人 / 序号)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(3000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token') || ''
  const post = async (url, body) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    })
    return { status: r.status, text: await r.text() }
  }
  const get = async (url) => {
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } })
    return { status: r.status, text: await r.text() }
  }
  const saved = await post('/api/px/mix/save', {
    工单号: 'GD-2026-11-0007',
    工单行号: 5,
    开始时间: '2026-12-06 08:31',
    结束时间: '2026-12-06 09:12',
    转速: '1200',
    物料水分: '8.5%',
  })
  let docNo = ''
  try { docNo = (JSON.parse(saved.text).data || {}).单据编号 || '' } catch { /* ignore */ }
  const doc = docNo ? await get('/api/px/mix/doc?docNo=' + encodeURIComponent(docNo)) : { status: 0, text: '' }
  return { saved, docNo, doc }
})
console.log(JSON.stringify(out, null, 2))
