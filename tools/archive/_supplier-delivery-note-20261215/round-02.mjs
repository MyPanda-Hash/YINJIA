// round-02:8090 历史送货单打印页(内部账号)
const task = await taskSpace('supplier-delivery-note-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes', { timeout: 60000 })
await page.waitForTimeout(7000)
const st = await page.evaluate(() => ({ hash: location.hash, atLogin: !!document.querySelector('input[placeholder*="账号"]') }))
console.log('state:', JSON.stringify(st))
if (st.atLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(9000)
  await page.goto('http://127.0.0.1:8090/#/scm/supplierDeliveryNotes', { timeout: 60000 })
  await page.waitForTimeout(7000)
}
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.sdn-list .el-table__body tbody tr')]
  return {
    hash: location.hash,
    title: (document.querySelector('.sdn-title') || {}).textContent || '',
    hasCheckbox: !!document.querySelector('.sdn-filter .el-checkbox'),
    rowCount: rows.length,
    rows: rows.slice(0, 4).map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())),
    total: (document.querySelector('.sdn-total') || {}).textContent || '',
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-20261215/round-02-list.png' })
