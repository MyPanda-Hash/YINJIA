const task = await taskSpace('selfmade-qty-20261209')
const page = task.page('p1')
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

// 用原生 setter 写值并派发 input —— el-input 的 v-model 才会更新（读数同样读 value）
await page.evaluate(() => {
  const setVal = (el, v) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  setVal(document.querySelector('input[placeholder="如 BK1-D/10"]'), '测试-QTY')
  setVal(document.querySelector('input[placeholder="如 261025"]'), 'QTY261209')
  const qs = [...document.querySelectorAll('td.sme-qty input')]
  if (qs.length < 2) document.querySelector('.sme-add')?.click()
})
await page.waitForTimeout(800)
await page.evaluate(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const qs = [...document.querySelectorAll('td.sme-qty input')]
  setter.call(qs[0], '10')
  qs[0].dispatchEvent(new Event('input', { bubbles: true }))
  qs[0].dispatchEvent(new Event('change', { bubbles: true }))
  setter.call(qs[qs.length - 1], '2.5')
  qs[qs.length - 1].dispatchEvent(new Event('input', { bubbles: true }))
  qs[qs.length - 1].dispatchEvent(new Event('change', { bubbles: true }))
})
await page.waitForTimeout(1800)
const state = await page.evaluate(() => ({
  no: document.querySelector('.sme-no input')?.value || '',
  rows: [...document.querySelectorAll('.sme-table tbody tr')].length,
  qty: [...document.querySelectorAll('td.sme-qty input')].map((i) => i.value),
  qrText: (document.querySelector('.sme-qr-text')?.textContent || '').trim(),
  qrImg: !!document.querySelector('.sme-qr-img'),
  materials: [...document.querySelectorAll('.sme-merge input')].map((i) => i.value),
}))
console.log('BEFORE SAVE', JSON.stringify(state, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-03-filled.png' })

await page.click('.sme-bar .el-button--primary', { label: '保存单据' })
await page.waitForTimeout(5000)
const after = await page.evaluate(() => ({
  no: document.querySelector('.sme-no input')?.value || '',
  rows: [...document.querySelectorAll('.sme-table tbody tr')].length,
  qty: [...document.querySelectorAll('td.sme-qty input')].map((i) => i.value),
  qrText: (document.querySelector('.sme-qr-text')?.textContent || '').trim(),
  msg: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()).join(' | '),
}))
console.log('AFTER SAVE', JSON.stringify(after, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-04-saved.png' })
