// 作废上一轮接口造的两张料码单 → 回到"可打" → UI 勾两张单一起打
const task = await taskSpace('supplier-delivery-batch-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes', { timeout: 60000 })
await page.waitForTimeout(4000)
await page.evaluate(async () => {
  const tk = localStorage.getItem('mes_token')
  const H = { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }
  for (const docNo of ['MQ-2026-12-0009', 'MQ-2026-12-0010']) {
    await fetch('/api/px/puLabel/void', { method: 'POST', headers: H, body: JSON.stringify({ docNo }) })
  }
})
await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes?t=' + Date.now(), { timeout: 60000 })
await page.waitForTimeout(3000)
await page.evaluate(() => { const b = [...document.querySelectorAll('.el-button')].find((x) => (x.textContent || '').includes('查询')); if (b) b.click() })
await page.waitForTimeout(2500)
// 勾两张(点 checkbox 的 label 区)
await page.evaluate(() => {
  document.querySelectorAll('.sdn-list .el-table__body .el-checkbox').forEach((c) => c.click())
})
await page.waitForTimeout(6000)
const state = await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.sdn-docbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()),
  lineDocNos: [...new Set([...document.querySelectorAll('.sdn-detail .el-table__body tbody tr')].map((tr) => ((tr.querySelectorAll('td')[0] || {}).textContent || '').trim()))],
  cards: [...document.querySelectorAll('.sdn-printbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()),
  btn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
}))
console.log('picked:', JSON.stringify(state))
// 填两行的每箱数量(第一行 50、第二行 60),真鼠标不便,直接原生 setter
await page.evaluate(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const rows = [...document.querySelectorAll('.sdn-detail .el-table__body tbody tr')]
  rows.forEach((tr, i) => {
    const inp = tr.querySelector('input.el-input__inner')
    if (!inp) return
    setter.call(inp, i === 0 ? '50' : '60')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new Event('change', { bubbles: true }))
    inp.blur()
  })
})
await page.waitForTimeout(1500)
console.log('cards:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.sdn-printbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()))))
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(300) } catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-batch-20261215/round-06-batch-ready.png' })
