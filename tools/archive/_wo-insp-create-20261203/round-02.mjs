const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/login', { timeout: 60000 })
await page.waitForTimeout(2500)
const before = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300))
console.log('BEFORE: ' + before)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
  const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
  if (acc) setVal(acc, 'admin')
  if (pwd) setVal(pwd, '123456')
})
await page.waitForTimeout(300)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(6000)
const after = await page.evaluate(() => ({ hash: location.hash, body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300) }))
console.log(JSON.stringify(after, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r02-after-login.png' })
