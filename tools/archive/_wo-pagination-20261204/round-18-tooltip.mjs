const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://localhost:5173/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(8000)
const before = await page.evaluate(() => {
  window.__lt = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)) }).observe({ entryTypes: ['longtask'] })
  return { rows: document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length, th: document.querySelectorAll('.el-table__header-wrapper thead th').length }
})
await page.click('.el-pager li.number:nth-child(2)')
await page.waitForTimeout(3000)
console.log('实验版(关 tooltip): ' + JSON.stringify({ ...before, longtasks: await page.evaluate(() => window.__lt) }))
await task.finish({ keep: [] })
