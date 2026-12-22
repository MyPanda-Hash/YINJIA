const task = await useTaskSpace('supplier-print-no-over-20261222')
const page = task.page('p1')
await page.evaluate(() => {
  const setVal = (el, v) => {
    if (!el) return
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForURL('**/#/dashboard', { timeout: 20000 }).catch(() => {})
await page.waitForTimeout(3000)
await page.goto('http://127.0.0.1:8090/#/scm/supplierAccount', { timeout: 30000 })
await page.waitForTimeout(3000)
const info = await page.evaluate(() => {
  const pageEl = document.querySelector('.sa-page')
  const defaults = document.querySelector('.sa-defaults')
  const inputs = defaults ? [...defaults.querySelectorAll('input')].map((i) => ({ value: i.value, placeholder: i.placeholder })) : []
  const table = document.querySelector('.sa-page .el-table')
  const headers = table ? [...table.querySelectorAll('th')].map((t) => (t.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean) : []
  return {
    hash: location.hash,
    factory: localStorage.getItem('mes_factory'),
    defaultsText: (defaults?.innerText || '').replace(/\s+/g, ' ').trim(),
    defaultsInputs: inputs,
    tableHeaders: headers,
    bodyHasOverRatio: (document.body.innerText || '').includes('最高超额比例'),
    bodyHasNoOverHint: (document.body.innerText || '').includes('供应商打印不允许超送'),
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-print-no-over-20261222/round-02-supplier-account.png' }))
