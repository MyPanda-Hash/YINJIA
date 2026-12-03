const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')
const setVal = async (selector, value) => page.evaluate(({ selector, value }) => {
  const el = document.querySelector(selector)
  if (!el) return 'no-el'
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  return el.value
}, { selector, value })

console.log('fill product: ' + await setVal('input[placeholder="搜索-产品功能"]', 'A-32-32'))
await page.waitForTimeout(2000)
console.log(JSON.stringify(await page.evaluate(() => ({
  dropdowns: [...document.querySelectorAll('.el-select-dropdown, .el-autocomplete-suggestion, .el-popper')].map((d) => ({
    cls: d.className.slice(0, 60),
    items: [...d.querySelectorAll('li, .el-select-dropdown__item, .el-autocomplete-suggestion__item, .el-option')].map((i) => (i.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 10),
  })).slice(0, 6),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 600),
})), null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r04-product-search.png', fullPage: true })
