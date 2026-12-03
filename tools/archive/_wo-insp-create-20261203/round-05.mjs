const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')

const opened = await page.evaluate(() => {
  const item = [...document.querySelectorAll('.el-form-item')].find((e) => (e.textContent || '').includes('产品编码'))
  if (!item) return 'no-form-item'
  const sel = item.querySelector('.el-select')
  if (!sel) return 'no-select'
  const wrap = sel.querySelector('.el-select__wrapper') || sel
  wrap.click()
  return 'clicked:' + sel.className
})
console.log('open product select: ' + opened)
await page.waitForTimeout(600)
const typed = await page.evaluate(() => {
  const item = [...document.querySelectorAll('.el-form-item')].find((e) => (e.textContent || '').includes('产品编码'))
  const input = item && item.querySelector('.el-select input')
  if (!input) return 'no-input'
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(input, 'A-32-32')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return 'typed'
})
console.log('type: ' + typed)
await page.waitForTimeout(2500)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')]
  .filter((e) => (e.offsetParent !== null))
  .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()))
console.log(JSON.stringify(opts, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r05-options.png', fullPage: true })
