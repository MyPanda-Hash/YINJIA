const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
// 选「测试库」并填账号密码(登录页)
await page.evaluate(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item, .el-option')].find((el) => (el.textContent || '').trim() === 'YINJIA-MES·测试库')
  if (opt) opt.click()
})
await page.waitForTimeout(600)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const a = ins.find((i) => (i.placeholder || '').includes('登录账号'))
  const p = ins.find((i) => i.type === 'password')
  if (a) setVal(a, 'kblverify')
  if (p) setVal(p, '123456')
})
await page.waitForTimeout(300)
await page.click('button', { label: 'sign in' })
await page.waitForTimeout(7000)
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
  dateInputs: [...document.querySelectorAll('.dsr-date input')].map((i) => i.value),
  rail: (document.querySelector('.doc-select-rail')?.innerText || '').replace(/\s+/g, ' ').slice(0, 180),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-18.png' })
