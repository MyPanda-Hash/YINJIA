const task = await taskSpace('selfmade-qty-20261209')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 45000 })
await page.waitForTimeout(2500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

await page.fill('input[placeholder="如 BK1-D/10"]', '测试-QTY')
await page.fill('input[placeholder="如 261025"]', 'QTY261209')
await page.fill('td.sme-qty input', '10')
await page.click('.sme-add', { label: '新增子批次' })
await page.waitForTimeout(300)
const qty2 = (await page.evaluate(() => [...document.querySelectorAll('td.sme-qty input')].map((i) => i.value)))
console.log('qty inputs before fill2 =', JSON.stringify(qty2))
await page.fill('td.sme-qty:nth-of-type(1) input', '10')
const all = await page.evaluate(() => [...document.querySelectorAll('td.sme-qty input')])
// 第二行数量
await page.evaluate(() => {
  const ins = [...document.querySelectorAll('td.sme-qty input')]
  const el = ins[ins.length - 1]
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(el, '2.5')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
})
await page.waitForTimeout(1500)
const state = await page.evaluate(() => ({
  no: document.querySelector('.sme-no input')?.value || '',
  rows: [...document.querySelectorAll('.sme-table tbody tr')].length,
  qty: [...document.querySelectorAll('td.sme-qty input')].map((i) => i.value),
  qrText: (document.querySelector('.sme-qr-text')?.textContent || '').trim(),
  qrImg: !!document.querySelector('.sme-qr-img'),
  saveLoading: !!document.querySelector('.sme-bar .el-button--primary.is-loading'),
}))
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-02-filled.png' })

await page.click('.sme-bar .el-button--primary', { label: '保存单据' })
await page.waitForTimeout(4000)
const after = await page.evaluate(() => ({
  no: document.querySelector('.sme-no input')?.value || '',
  rows: [...document.querySelectorAll('.sme-table tbody tr')].length,
  qty: [...document.querySelectorAll('td.sme-qty input')].map((i) => i.value),
  qrText: (document.querySelector('.sme-qr-text')?.textContent || '').trim(),
  msg: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()).join(' | '),
}))
console.log(JSON.stringify(after, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-03-saved.png' })
