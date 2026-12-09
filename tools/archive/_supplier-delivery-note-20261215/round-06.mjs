// round-06:选中送货单 → 看明细/按钮状态 → 填每箱数量(100)→ 张数
const task = await taskSpace('supplier-delivery-note-20261215')
const page = task.page('p1')
await page.evaluate(() => {
  const tr = document.querySelector('.sdn-list .el-table__body tbody tr')
  const td = tr ? [...tr.querySelectorAll('td')][0] : null
  if (td) td.click()
})
await page.waitForTimeout(3500)
const detail = await page.evaluate(() => {
  const d = document.querySelector('.sdn-detail')
  const rows = d ? [...d.querySelectorAll('.el-table__body tbody tr')] : []
  return {
    chips: [...document.querySelectorAll('.sdn-docbar .sdn-chip')].map((c) => (c.textContent || '').trim()),
    lineRows: rows.slice(0, 3).map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())),
    printBtn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
    totalCards: (document.querySelectorAll('.sdn-printbar .sdn-chip')[1] || {}).textContent || '',
    labelRows: [...document.querySelectorAll('.sdn-detail .sdn-rec-title ~ .el-table__body tbody tr, .sdn-detail .el-table__body tbody tr')].length,
  }
})
console.log('detail:', JSON.stringify(detail, null, 2))
// 填每箱数量 = 100(el-input-number 的内层 input)
await page.evaluate(() => {
  const box = [...document.querySelectorAll('.sdn-detail .el-table__body tbody tr')][0]
  const inp = box ? box.querySelector('input.el-input__inner') : null
  if (!inp) return
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, '100')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  inp.blur()
})
await page.waitForTimeout(1500)
console.log(JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.sdn-detail .el-table__body tbody tr')]
  return {
    firstRowCells: rows[0] ? [...rows[0].querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()) : [],
    totalCards: (document.querySelectorAll('.sdn-printbar .sdn-chip')[1] || {}).textContent || '',
    printBtn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
  }
}), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-20261215/round-06-detail-box.png' })
