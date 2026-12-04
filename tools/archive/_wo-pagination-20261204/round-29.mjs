const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 60000 })
await page.waitForTimeout(1200)
const marks = await page.evaluate(async () => {
  const waitFor = async (fn, limit = 12000) => {
    const t0 = performance.now()
    while (performance.now() - t0 < limit) { if (fn()) return Math.round(performance.now()); await new Promise((r) => setTimeout(r, 30)) }
    return null
  }
  return {
    rowsAt: await waitFor(() => document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length > 0),
    dpAt: await waitFor(() => document.querySelectorAll('.dp-plan, .dp-out-fill').length > 0),
  }
})
console.log('8090 进入(渐进): ' + JSON.stringify(marks))
await page.waitForTimeout(1500)
const before = await page.evaluate(() => ({
  rows: document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length,
  th: document.querySelectorAll('.el-table__header-wrapper thead th').length,
  dp: document.querySelectorAll('.dp-plan, .dp-out-fill').length,
  total: (document.querySelector('.el-pagination__total')?.textContent || '').trim(),
}))
console.log('稳定后: ' + JSON.stringify(before))
await page.evaluate(() => {
  window.__lt = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)) }).observe({ entryTypes: ['longtask'] })
})
const t0 = await page.evaluate(() => {
  const start = performance.now()
  ;[...document.querySelectorAll('.el-pager li.number')].find((li) => li.textContent.trim() === '2')?.click()
  return start
})
await page.waitForTimeout(2000)
const flip = await page.evaluate(() => ({
  lt: window.__lt,
  first: (document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row')[0]?.querySelector('td .el-link')?.textContent || '').trim(),
}))
console.log('翻页: ' + JSON.stringify(flip))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-29-8090-progressive.png' })
await task.finish({ keep: [] })
