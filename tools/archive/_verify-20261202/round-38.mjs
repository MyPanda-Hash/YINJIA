const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const item = [...document.querySelectorAll('.q-signrow .q-signitem')].find(p => (p.querySelector('.q-signitem-label')?.textContent||'').trim().startsWith('责任人'))
  const inp = item?.querySelector('input')
  if (inp) {
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    set.call(inp, '李四')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
  }
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find(x => (x.textContent||'').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(2200)
console.log(JSON.stringify(await page.evaluate(() => ({
  toasts: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-3),
  sign: [...document.querySelectorAll('.q-signrow .q-signitem')].map(p => ({ label: (p.querySelector('.q-signitem-label')?.textContent||'').trim(), value: (p.querySelector('input')?.value ?? '') })),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-38-bhc2-edit.png' })
