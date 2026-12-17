const task = await useTaskSpace('shipnote-print-20261217')
const page = task.page('p1')
const btns = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => (b.innerText || '').includes('打印')).map((b) => ({ text: (b.innerText || '').replace(/\s+/g, ' ').trim(), cls: b.className.slice(0, 120) })))
console.log(JSON.stringify(btns, null, 2))
// 点击工具栏「打印」组的下拉箭头(主按钮右边那颗)
const opened = await page.evaluate(() => {
  const all = [...document.querySelectorAll('button')]
  const trig = all.find((b) => (b.getAttribute('aria-label') || '').includes('打印') || (b.className || '').includes('dropdown') && (b.innerText || '').includes('打印'))
  const printBtns = all.filter((b) => (b.innerText || '').trim() === '打印' || (b.innerText || '').includes('打印'))
  const cand = printBtns.find((b) => /arrow|caret|dropdown|▼/i.test(b.className + b.innerHTML)) || trig
  if (cand) { cand.click(); return { clicked: cand.className.slice(0, 100), html: cand.outerHTML.slice(0, 200) } }
  // Element Plus: 下拉箭头是主按钮后面的 .el-dropdown__caret-button
  const caret = document.querySelector('.el-dropdown__caret-button')
  if (caret) { caret.click(); return { clicked: 'caret', html: caret.outerHTML.slice(0, 200) } }
  return { clicked: null, count: printBtns.length }
})
console.log(JSON.stringify(opened, null, 2))
await page.waitForTimeout(800)
const menu = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item, .el-dropdown-menu li')].map((li) => (li.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean))
console.log(JSON.stringify({ menu }, null, 2))
