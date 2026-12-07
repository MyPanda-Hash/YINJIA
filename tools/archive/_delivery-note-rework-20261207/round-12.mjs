const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const opened = await page.evaluate(() => {
  const sel = [...document.querySelectorAll('.el-select')].find((e) => (e.innerText || '').includes('YINJIA-MES'))
  if (!sel) return 'no-select'
  const w = sel.querySelector('.el-select__wrapper') || sel
  w.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return (sel.innerText || '').replace(/\s+/g, ' ').trim()
})
await page.waitForTimeout(600)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')]
  .filter((e) => e.offsetParent).map((e) => ({ text: (e.textContent || '').trim(), cls: String(e.className) })))
console.log('opened', opened)
console.log(JSON.stringify(opts, null, 1))
