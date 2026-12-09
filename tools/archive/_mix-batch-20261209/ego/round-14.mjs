// round-14:最大混料重量 = 页面内缓存(不写库):输入即折算;刷新就清空;提交后仍留着接着下一锅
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

const read = () => page.evaluate(() => ({
  input: ([...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('50（kg）')) || {}).value || '',
  card: ([...document.querySelectorAll('.mp-card')][1] || {}).innerText || '',
  lines: [...document.querySelectorAll('.mp-line')].map((l) => (l.innerText || '').replace(/\s+/g, ' ').trim()),
  weightBtn: [...document.querySelectorAll('.mp-weight button')].length,
}))

out.initial = await read()

// 输入 10(不点任何按钮)→ 防抖后重拉 task,本锅/本批应投按 10 折算
await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('50（kg）'))
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, '10')
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(1600)
out.afterType = await read()

// 刷新:页面内缓存 → 清空,本锅回到剩余全部(证明没写库)
await page.reload({ timeout: 30000 })
await page.waitForTimeout(2800)
out.afterReload = await read()

// 再填 10,确认三种料 → 第 1 锅提交;提交后输入框仍 10、下一锅仍按 10 折算
await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('50（kg）'))
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, '10')
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(900)
out.confirm = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const rows = [
    { 物料编号: 'A-32-26', 物料名称: '载银颗粒碳', 物料批次: 'B-A32-2601', 实际用量: 5.02, 最大混料重量: 10 },
    { 物料编号: 'AGC-2040', 物料名称: '颗粒载银炭', 物料批次: 'B-AGC-0901', 实际用量: 3.01, 最大混料重量: 10 },
    { 物料编号: 'A-57-01', 物料名称: '压电抑菌陶瓷球', 物料批次: 'B-A57-1201', 实际用量: 2.0, 最大混料重量: 10 },
  ]
  const res = []
  for (const row of rows) {
    const r = await fetch('/api/px/mix/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token ? `Bearer ${token}` : '' },
      body: JSON.stringify({ 工单号: 'GD-2026-12-0017', 工单行号: 1, 工单行id: 5232, ...row }),
    })
    res.push((await r.text()).slice(0, 90))
  }
  return res
})
await page.reload({ timeout: 30000 })
await page.waitForTimeout(2500)
// 刷新后页面缓存已丢(预期);重新填 10 再提交本锅
await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('50（kg）'))
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, '10')
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(900)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('提交本锅') && !x.disabled)
  if (b) b.click()
})
await page.waitForTimeout(1000)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.el-message-box button')].find((x) => (x.textContent || '').includes('确定提交'))
  if (b) b.click()
})
await page.waitForTimeout(3200)
out.afterSubmit = await read()
out.done = await page.evaluate(() => ([...document.querySelectorAll('.mp-batch-done')][0] || {}).innerText || '')

console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-14.png', fullPage: true })
await task.finish({ keep: [] })
