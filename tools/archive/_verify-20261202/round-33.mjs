const task = await taskSpace('verify-20261202')
const page = task.page('p1')
// 勾选成品 + 数量 10
await page.evaluate(() => {
  const lab = [...document.querySelectorAll('.rs-stock-type')].find(e => (e.textContent||'').includes('成品'))
  const tr = lab?.closest('tr')
  const cb = tr?.querySelector('input[type="checkbox"]')
  if (cb && !cb.checked) cb.click()
  const qty = tr?.querySelector('input.el-input__inner')
  if (qty) {
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    set.call(qty, '10')
    qty.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const sel = tr?.querySelector('.el-select')
  if (sel) {
    sel.click()
    sel.querySelector('input')?.click()
  }
})
await page.waitForTimeout(800)
const picked = await page.evaluate(() => {
  const opts = [...document.querySelectorAll('.el-select-dropdown__item')].filter(e => e.offsetParent !== null)
  const t = opts.find(e => (e.textContent||'').trim() === '返工')
  if (t) { t.click(); return true }
  return false
})
await page.waitForTimeout(600)
// 保存为草稿
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find(x => (x.textContent||'').trim() === '保存为草稿')
  if (b) b.click()
})
await page.waitForTimeout(2500)
console.log(JSON.stringify(await page.evaluate(() => ({
  picked: true,
  toasts: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-3),
  stockRows: [...document.querySelectorAll('.rs-stock-type')].map(l => {
    const tr = l.closest('tr')
    return {
      label: (l.textContent||'').replace(/\s+/g,' ').trim(),
      checked: tr?.querySelector('input[type="checkbox"]')?.checked,
      qty: tr?.querySelector('input.el-input__inner')?.value,
      way: (tr?.querySelector('.el-select')?.textContent||'').replace(/\s+/g,' ').trim(),
    }
  }),
  depts: [...document.querySelectorAll('table.rs-t tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => (td.textContent||'').replace(/\s+/g,' ').trim())).filter(r => r.some(x => ['开发部','品质部','成型工艺科','计划组'].includes(x))),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-33-rd-saved.png' })
