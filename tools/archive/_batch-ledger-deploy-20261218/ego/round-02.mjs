const task = await useTaskSpace('batch-ledger-deploy-20261218')
const page = task.page('p1')
const fields = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const account = ins.find((i) => (i.placeholder || '').includes('登录账号'))
  const password = ins.find((i) => (i.placeholder || '').includes('登录密码'))
  if (!account || !password) return { ok: false, placeholders: ins.map((i) => i.placeholder) }
  setVal(account, 'admin')
  setVal(password, '123456')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (!btn) return { ok: false, reason: 'no enter button' }
  btn.click()
  return { ok: true }
})
console.log('login', JSON.stringify(fields))
await page.waitForTimeout(5000)
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 600),
})), null, 2))
