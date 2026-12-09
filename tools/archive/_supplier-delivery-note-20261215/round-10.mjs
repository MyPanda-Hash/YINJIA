// round-10:撤掉刚用接口造的材料码单(恢复可打)→ 页面重载 → 真点「打印材料码」
const task = await taskSpace('supplier-delivery-note-20261215')
const page = task.page('p1')
// 1) 作废 round-09 用接口建的那张,回到可打状态
await page.evaluate(async () => {
  const tk = localStorage.getItem('mes_token')
  await fetch('/api/px/puLabel/void', { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ docNo: 'MQ-2026-12-0007' }) })
})
await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes', { timeout: 60000 })
await page.waitForTimeout(6000)
// 2) 选中 + 填每箱数量
await page.evaluate(() => {
  const tr = document.querySelector('.sdn-list .el-table__body tbody tr')
  const td = tr ? [...tr.querySelectorAll('td')][0] : null
  if (td) td.click()
})
await page.waitForTimeout(3000)
await page.evaluate(() => {
  const row = [...document.querySelectorAll('.sdn-detail .el-table__body tbody tr')][0]
  const inp = row ? row.querySelector('input.el-input__inner') : null
  if (!inp) return
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, '100')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  inp.blur()
})
await page.waitForTimeout(1200)
console.log('before print:', JSON.stringify(await page.evaluate(() => ({
  btn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
  cards: (document.querySelectorAll('.sdn-printbar .sdn-chip')[1] || {}).textContent || '',
}))))
// 3) 真点(ego 的鼠标点击,不是 JS .click())
await page.click('.sdn-printbar .el-button--primary', { label: '打印材料码' })
await page.waitForTimeout(12000)
console.log(JSON.stringify(await page.evaluate(() => ({
  btn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
  msgs: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
  recRows: [...document.querySelectorAll('.sdn-detail .el-table__body tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())).slice(-2),
  hasPrintHost: !!document.getElementById('yj-print-host'),
})), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-20261215/round-10-after-print.png' })
