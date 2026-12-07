const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const ins = [...document.querySelectorAll('input')]
  return ins.map((i, idx) => ({ idx, cls: i.className, ro: i.readOnly, disp: i.getAttribute('placeholder'), parent: i.parentElement?.className?.slice(0, 60) }))
}), null, 2))
await page.evaluate(() => {
  const ins = [...document.querySelectorAll('input')]
  const f = ins[3] || ins[1]
  if (f) { f.click(); f.focus() }
})
await page.waitForTimeout(800)
console.log(JSON.stringify(await page.evaluate(() => ({
  options: [...document.querySelectorAll('.el-select-dropdown__item, .el-option, .factory-item')].map((el) => (el.textContent || '').trim()).filter(Boolean),
  popups: [...document.querySelectorAll('[class*="dropdown"]')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 10),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-17.png' })
