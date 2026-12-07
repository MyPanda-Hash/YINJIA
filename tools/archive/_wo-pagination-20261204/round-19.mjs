// 打包版 8090 复核:分页 + 翻页 + 跨页勾选
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(9000)

const snap = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row')]
  return {
    chunk: [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')).filter((s) => /index-/.test(s || ''))[0],
    rows: rows.length,
    firstNo: (rows[0]?.querySelector('td .el-link')?.textContent || '').trim(),
    lastNo: (rows[rows.length - 1]?.querySelector('td .el-link')?.textContent || '').trim(),
    total: (document.querySelector('.el-pagination__total')?.textContent || '').trim(),
    active: (document.querySelector('.el-pager li.is-active')?.textContent || '').trim(),
    pageCount: document.querySelectorAll('.el-pager li.number').length,
    dateCells: document.querySelectorAll('.dp-plan, .dp-out-fill').length,
    checked: document.querySelectorAll('.el-table__body-wrapper tbody tr .el-checkbox.is-checked').length,
    dateInputs: [...document.querySelectorAll('.wol-query .el-date-editor input')].map((i) => i.value),
  }
})
console.log('进入(8090): ' + JSON.stringify(await snap()))

await page.click('.el-pager li.number:nth-child(2)')
await page.waitForTimeout(2500)
console.log('第 2 页: ' + JSON.stringify(await snap()))

// 第 2 页勾一行 → 回第 1 页 → 勾选应保留
await page.evaluate(() => {
  const tr = document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row')[0]
  tr?.querySelectorAll('td')[3]?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
})
await page.waitForTimeout(700)
await page.click('.el-pager li.number:nth-child(1)')
await page.waitForTimeout(1500)
console.log('回第 1 页(第 2 页勾的行仍在 checked): ' + JSON.stringify(await snap()))

// 每页条数改成 20
await page.evaluate(() => {
  const sel = document.querySelector('.el-pagination .el-select')
  sel?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
})
await page.waitForTimeout(800)
await page.evaluate(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item')].find((o) => (o.textContent || '').includes('20'))
  opt?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
})
await page.waitForTimeout(2500)
console.log('每页改 20: ' + JSON.stringify(await snap()))
console.log('本机偏好: ' + await page.evaluate(() => localStorage.getItem('yj.woListPageSize.admin')))

await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-19-8090-pager.png' })
await task.finish({ keep: [] })
