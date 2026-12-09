const task = await taskSpace('selfmade-qty-20261209')
const page = task.page('p2')

// ── ① 录入：材料名/主批次 + 两个子批次数量 10 / 2.5，保存 ──────────────────
await page.goto('http://127.0.0.1:8090/?_ts=' + Date.now() + '#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(3000)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  setVal(document.querySelector('input[placeholder="如 BK1-D/10"]'), '测试-QTY2')
  setVal(document.querySelector('input[placeholder="如 261025"]'), 'QTY261209B')
  if (document.querySelectorAll('td.sme-qty input').length < 2) document.querySelector('.sme-add')?.click()
})
await page.waitForTimeout(900)
await page.evaluate(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const qs = [...document.querySelectorAll('td.sme-qty input')]
  setter.call(qs[0], '10')
  qs[0].dispatchEvent(new Event('input', { bubbles: true }))
  setter.call(qs[qs.length - 1], '2.5')
  qs[qs.length - 1].dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(1600)
console.log('ENTRY', JSON.stringify(await page.evaluate(() => ({
  qrText: (document.querySelector('.sme-qr-text')?.textContent || '').trim(),
  qty: [...document.querySelectorAll('td.sme-qty input')].map((i) => i.value),
})), null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-07-8090-entry.png' })

await page.click('.sme-bar .el-button--primary', { label: '保存单据' })
await page.waitForTimeout(4500)
const saved = await page.evaluate(() => ({
  no: document.querySelector('.sme-no input')?.value || '',
  qty: [...document.querySelectorAll('td.sme-qty input')].map((i) => i.value),
  qrText: (document.querySelector('.sme-qr-text')?.textContent || '').trim(),
}))
console.log('SAVED', JSON.stringify(saved, null, 2))

// ── ② 查询：按主批次查，打印二维码应带整单总数量 ──────────────────────────
await page.goto('http://127.0.0.1:8090/#/rd/selfmadeQuery', { timeout: 60000 })
await page.waitForTimeout(3000)
await page.evaluate(() => {
  const ins = [...document.querySelectorAll('.smq-bar input')]
  const kw = ins[ins.length - 1]
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(kw, 'QTY261209B')
  kw.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.smq-bar button')].find((b) => (b.textContent || '').includes('查询'))
  btn?.click()
})
await page.waitForTimeout(2500)
const table = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row')]
  return rows.slice(0, 4).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim())
})
console.log('QUERY ROWS', JSON.stringify(table, null, 2))
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row')]
  const tr = rows.find((r) => (r.innerText || '').includes('QTY261209B-1'))
  const btn = tr ? [...tr.querySelectorAll('button')].find((b) => (b.textContent || '').includes('打印二维码')) : null
  btn?.click()
})
await page.waitForTimeout(2000)
const qr = await page.evaluate(() => ({
  text: (document.querySelector('.smq-qr-text')?.textContent || '').trim(),
  open: !!document.querySelector('.el-dialog'),
}))
console.log('QUERY QR', JSON.stringify(qr, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-08-8090-query-qr.png' })
