const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(8000)
// 清掉我测试时写进本机偏好的每页条数,回到默认 50
await page.evaluate(() => localStorage.removeItem('yj.woListPageSize.admin'))
await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(9000)
const snap = () => page.evaluate(() => ({
  rows: document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length,
  total: (document.querySelector('.el-pagination__total')?.textContent || '').trim(),
  size: (document.querySelector('.el-pagination .el-select__placeholder, .el-pagination .el-select__selected-item')?.textContent || '').trim(),
  empty: (document.querySelector('.el-table__empty-text')?.textContent || '').trim(),
  count: (document.querySelector('.wol-count')?.textContent || '').replace(/\s+/g, ' ').trim(),
}))
console.log('默认每页(应 50): ' + JSON.stringify(await snap()))
// 空结果:搜一个不存在的关键字
await page.evaluate(() => {
  const inp = document.querySelector('.wol-query .el-input__inner')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, 'ZZZ-NOT-EXIST')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.click('.wol-query .el-button--success')
await page.waitForTimeout(2500)
console.log('空结果: ' + JSON.stringify(await snap()))
await page.evaluate(() => localStorage.removeItem('yj.woListPageSize.admin'))
await task.finish({ keep: [] })
