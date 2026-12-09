const task = await taskSpace('yinjia-prod-approval-fix-20261209')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/login', { timeout: 60000 })
await page.waitForTimeout(3000)
const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    if (!el) return false
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }
  const ins = [...document.querySelectorAll('input')]
  const acc = ins.find((i) => (i.placeholder || '').includes('账号') || i.type === 'text')
  const pwd = ins.find((i) => i.type === 'password')
  return {
    placeholders: ins.map((i) => i.placeholder + '/' + i.type),
    acc: setVal(acc, 'admin'),
    pwd: setVal(pwd, '123456'),
  }
})
console.log('filled=' + JSON.stringify(filled))
await page.waitForTimeout(400)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
  return !!btn
})
await page.waitForTimeout(6000)
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  bodySnippet: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
})), null, 2))
