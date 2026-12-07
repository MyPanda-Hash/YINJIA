const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.evaluate(() => { try { localStorage.clear() } catch (e) {} })
await page.goto('http://127.0.0.1:8091/?_r=' + Date.now() + '#/login', { timeout: 30000 })
await page.waitForTimeout(3500)
await page.evaluate(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item, .el-option')].find((el) => (el.textContent || '').trim() === 'YINJIA-MES')
  if (opt) opt.click()
})
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const a = ins.find((i) => (i.placeholder || '').includes('登录账号'))
  const p = ins.find((i) => i.type === 'password')
  if (a) setVal(a, 'admin')
  if (p) setVal(p, '123456')
})
await page.waitForTimeout(300)
await page.click('button', { label: 'sign in' })
await page.waitForTimeout(6000)
await page.goto('http://127.0.0.1:8091/?_r=' + Date.now() + '#/scm/supplierAccount', { timeout: 30000 })
await page.waitForTimeout(5000)
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  title: (document.querySelector('.sa-title')?.textContent || '').trim(),
  defaultsText: (document.querySelector('.sa-defaults')?.innerText || '').replace(/\s+/g, ' ').trim(),
  headers: [...document.querySelectorAll('.el-table__header th')].map((th) => (th.innerText || '').trim()).filter(Boolean),
  rows: [...document.querySelectorAll('.el-table__body tr')].length,
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-20.png' })
