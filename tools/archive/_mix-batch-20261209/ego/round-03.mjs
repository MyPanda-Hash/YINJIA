// round-03:保存最大混料重量(10kg) → 刷新页面验证不丢 → 接口确认三种料 → 提交本锅 → 读结果卡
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

// ① 填最大混料重量 10 并保存
await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('50（kg）'))
  if (!el) return
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, '10')
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.mp-weight button, .mp-card button')]
  const b = btns.find((x) => (x.textContent || '').includes('保存'))
  if (b) b.click()
})
await page.waitForTimeout(2500)
out.afterSave = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.mp-card')].slice(0, 2).map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim()),
  lines: [...document.querySelectorAll('.mp-line')].map((l) => (l.innerText || '').replace(/\s+/g, ' ').trim()),
  ok: (document.querySelector('.mp-ok') || {}).innerText || '',
  err: (document.querySelector('.mp-err') || {}).innerText || '',
}))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-03-a.png', fullPage: true })

// ② 关掉页面再进(刷新),验证最大重量还在
await page.reload({ timeout: 30000 })
await page.waitForTimeout(3000)
out.afterReload = await page.evaluate(() => ({
  card: ([...document.querySelectorAll('.mp-card')][1] || {}).innerText || '',
  weightInput: ([...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('50（kg）')) || {}).value || '',
}))

// ③ 没有电子秤硬件:用同一会话调接口确认三种料(等价于点「确认」那一步的落库)
out.confirm = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const call = async (body) => {
    const r = await fetch('/api/px/mix/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token ? `Bearer ${token}` : '' },
      body: JSON.stringify(body),
    })
    return { status: r.status, body: await r.text() }
  }
  const rows = [
    { 物料编号: 'A-32-26', 物料名称: '载银颗粒碳', 物料批次: 'B-A32-2601', 实际用量: 5.02 },
    { 物料编号: 'AGC-2040', 物料名称: '颗粒载银炭', 物料批次: 'B-AGC-0901', 实际用量: 3.01 },
    { 物料编号: 'A-57-01', 物料名称: '压电抑菌陶瓷球', 物料批次: 'B-A57-1201', 实际用量: 2.0 },
  ]
  const res = []
  for (const row of rows) {
    res.push(await call({ 工单号: 'GD-2026-12-0017', 工单行号: 1, 工单行id: 5232, ...row }))
  }
  return res
})

await page.reload({ timeout: 30000 })
await page.waitForTimeout(2500)
out.afterConfirm = await page.evaluate(() => ({
  progress: (document.querySelector('.mp-kv:nth-of-type(10)') || {}).innerText || '',
  card: [...document.querySelectorAll('.mp-card')].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 4),
  submitDisabled: (() => { const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('提交本锅')); return b ? b.disabled : null })(),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-03-b.png', fullPage: true })
await task.finish({ keep: [] })
