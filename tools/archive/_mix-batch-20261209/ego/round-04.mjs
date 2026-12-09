// round-04:提交第 1 锅 → 读结果卡 → 继续下一锅 → 提交第 2 锅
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

async function clickText(txt, scope) {
  return page.evaluate(([t, sc]) => {
    const root = sc ? document.querySelector(sc) : document
    const b = [...(root || document).querySelectorAll('button')].find((x) => (x.textContent || '').includes(t) && !x.disabled)
    if (!b) return false
    b.click()
    return true
  }, [txt, scope])
}

// ① 提交本锅(确认框)
await clickText('提交本锅')
await page.waitForTimeout(1200)
out.dialog = await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  return box ? { text: (box.innerText || '').replace(/\s+/g, ' '), buttons: [...box.querySelectorAll('button')].map((b) => (b.textContent || '').trim()) } : null
})
await clickText('确定提交', '.el-message-box')
await page.waitForTimeout(3500)
out.afterSubmit1 = await page.evaluate(() => ({
  done: ([...document.querySelectorAll('.mp-batch-done')][0] || {}).innerText || '',
  head: ([...document.querySelectorAll('.mp-card')][0] || {}).innerText || '',
  cards: [...document.querySelectorAll('.mp-card')].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 4),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean).slice(-6),
}))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-04-a.png', fullPage: true })

// ② 继续下一锅
await clickText('继续下一锅')
await page.waitForTimeout(1500)
out.afterContinue = await page.evaluate(() => ({
  done: !!document.querySelector('.mp-batch-done'),
  card: ([...document.querySelectorAll('.mp-card')][1] || {}).innerText || '',
  lines: [...document.querySelectorAll('.mp-line')].map((l) => (l.innerText || '').replace(/\s+/g, ' ').trim()),
}))

// ③ 第二锅:接口确认(换两个物料批次,验证混料记录逐行显示批次)
out.confirm2 = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const call = async (body) => {
    const r = await fetch('/api/px/mix/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token ? `Bearer ${token}` : '' },
      body: JSON.stringify(body),
    })
    return { status: r.status, body: (await r.text()).slice(0, 200) }
  }
  const rows = [
    { 物料编号: 'A-32-26', 物料名称: '载银颗粒碳', 物料批次: 'B-A32-2602', 实际用量: 5.3 },
    { 物料编号: 'AGC-2040', 物料名称: '颗粒载银炭', 物料批次: 'B-AGC-0902', 实际用量: 3.18 },
    { 物料编号: 'A-57-01', 物料名称: '压电抑菌陶瓷球', 物料批次: 'B-A57-1202', 实际用量: 2.12 },
  ]
  const res = []
  for (const row of rows) res.push(await call({ 工单号: 'GD-2026-12-0017', 工单行号: 1, 工单行id: 5232, ...row }))
  return res
})
await page.reload({ timeout: 30000 })
await page.waitForTimeout(2500)
await clickText('提交本锅')
await page.waitForTimeout(1200)
await clickText('确定提交', '.el-message-box')
await page.waitForTimeout(3500)
out.afterSubmit2 = await page.evaluate(() => ({
  done: ([...document.querySelectorAll('.mp-batch-done')][0] || {}).innerText || '',
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean).slice(-6),
  cards: [...document.querySelectorAll('.mp-card')].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 3),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-04-b.png', fullPage: true })
await task.finish({ keep: [] })
