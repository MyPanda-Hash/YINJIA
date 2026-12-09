// 第三轮 UI 验收:选单式 + 单选 + 打印记录(已打印才有)
const task = await taskSpace('supplier-delivery-note-v3-20261215')
const page = await task.page('p1')
await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes', { timeout: 90000 })
await page.waitForTimeout(6000)
const list = await page.evaluate(() => ({
  hash: location.hash,
  title: (document.querySelector('.sdn-title') || {}).textContent || '',
  chips: [...document.querySelectorAll('.sdn-bar .sdn-chip')].map((c) => (c.textContent || '').trim()),
  rows: [...document.querySelectorAll('.sdn-page .el-table__body tbody tr')].map((tr) => {
    const tds = [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
    return { doc: tds[1], order: tds[2], date: tds[4], ln: tds[5], qty: tds[6], status: tds[7], item: tds[9], qtyLine: tds[14] }
  }),
  radios: document.querySelectorAll('.sdn-page .el-radio').length,
  recVisible: !!document.querySelector('.sdn-rec'),
}))
console.log('LIST ' + JSON.stringify(list, null, 1))
// 选中第一组(点行)
await page.evaluate(() => {
  const tr = document.querySelector('.sdn-page .el-table__body tbody tr')
  if (tr) [...tr.querySelectorAll('td')][1].click()
})
await page.waitForTimeout(1500)
console.log('AFTER PICK ' + JSON.stringify(await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.sdn-printbar .sdn-chip')].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()),
  btn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
  inputs: document.querySelectorAll('.sdn-page .el-input-number input').length,
  recVisible: !!document.querySelector('.sdn-rec'),
})), null, 1))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-v3-20261215/r1-list.png' })
