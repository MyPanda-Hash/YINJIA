const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(9000)
const checkedN = () => page.evaluate(() => ({
  checked: document.querySelectorAll('.el-table__body-wrapper tbody tr .el-checkbox.is-checked').length,
  active: (document.querySelector('.el-pager li.is-active')?.textContent || '').trim(),
}))
// 第 1 页勾一行(点第 3 个 td,避开链接/日期格)
await page.evaluate(() => {
  const tr = document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row')[0]
  tr?.querySelectorAll('td')[2]?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
})
await page.waitForTimeout(700)
console.log('第 1 页勾一行: ' + JSON.stringify(await checkedN()))
await page.evaluate(() => [...document.querySelectorAll('.el-pager li.number')].find((li) => li.textContent.trim() === '2')?.click())
await page.waitForTimeout(1500)
console.log('翻到第 2 页: ' + JSON.stringify(await checkedN()))
await page.evaluate(() => [...document.querySelectorAll('.el-pager li.number')].find((li) => li.textContent.trim() === '1')?.click())
await page.waitForTimeout(1500)
console.log('回第 1 页: ' + JSON.stringify(await checkedN()))
await task.finish({ keep: [] })
