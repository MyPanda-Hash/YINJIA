// round-06:第 3 锅(收口) + 同一物料两个物料批次(多行) → 提交 → 读结果与库
const task = await taskSpace('mix-batch-20261209')
const page = await task.newPage()
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-12-0017&line=1', { timeout: 30000 })
await page.waitForTimeout(3000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

out.before = await page.evaluate(() => ({
  card: ([...document.querySelectorAll('.mp-card')][1] || {}).innerText || '',
  lines: [...document.querySelectorAll('.mp-line')].map((l) => (l.innerText || '').replace(/\s+/g, ' ').trim()),
}))

// 同一物料两个批次 + 另外两种料(第 3 锅只剩 0.6kg,应按实投分摊)
out.confirm = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const call = async (body) => {
    const r = await fetch('/api/px/mix/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token ? `Bearer ${token}` : '' },
      body: JSON.stringify(body),
    })
    return (await r.text()).slice(0, 180)
  }
  const rows = [
    { 物料编号: 'A-32-26', 物料名称: '载银颗粒碳', 物料批次: 'B-A32-2603', 实际用量: 0.16 },
    { 物料编号: 'A-32-26', 物料名称: '载银颗粒碳', 物料批次: 'B-A32-2604', 实际用量: 0.14 },
    { 物料编号: 'AGC-2040', 物料名称: '颗粒载银炭', 物料批次: 'B-AGC-0903', 实际用量: 0.18 },
    { 物料编号: 'A-57-01', 物料名称: '压电抑菌陶瓷球', 物料批次: 'B-A57-1203', 实际用量: 0.12 },
  ]
  const res = []
  for (const row of rows) res.push(await call({ 工单号: 'GD-2026-12-0017', 工单行号: 1, 工单行id: 5232, ...row }))
  return res
})
await page.reload({ timeout: 30000 })
await page.waitForTimeout(2500)
out.afterConfirm = await page.evaluate(() => ({
  lines: [...document.querySelectorAll('.mp-line')].map((l) => (l.innerText || '').replace(/\s+/g, ' ').trim()),
  progress: [...document.querySelectorAll('.mp-kv')].map((k) => (k.innerText || '').replace(/\s+/g, ' ')).slice(-1)[0],
}))

await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('提交本锅') && !x.disabled)
  if (b) b.click()
})
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.el-message-box button')].find((x) => (x.textContent || '').includes('确定提交'))
  if (b) b.click()
})
await page.waitForTimeout(3500)
out.done = await page.evaluate(() => ({
  done: ([...document.querySelectorAll('.mp-batch-done')][0] || {}).innerText || '',
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean).slice(-5),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-06.png', fullPage: true })
await task.finish({ keep: [] })
