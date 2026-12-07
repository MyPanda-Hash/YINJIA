// 量不同每页条数下「翻页」的长任务耗时(决定默认每页多少)
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()

const measure = async (size) => {
  await page.goto('http://localhost:5173/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
  await page.waitForTimeout(1500)
  await page.evaluate((s) => localStorage.setItem('yj.woListPageSize.admin', String(s)), size)
  await page.goto('http://localhost:5173/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
  await page.waitForTimeout(7000)
  const before = await page.evaluate(() => {
    window.__lt = []
    const obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)) })
    obs.observe({ entryTypes: ['longtask'] })
    return {
      rows: document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length,
      dateCells: document.querySelectorAll('.dp-plan, .dp-out-fill').length,
      total: (document.querySelector('.el-pagination__total')?.textContent || '').trim(),
    }
  })
  await page.click('.el-pager li.number:nth-child(2)')
  await page.waitForTimeout(3000)
  const lt = await page.evaluate(() => window.__lt)
  return { size, ...before, flipLongTasks: lt, flipTotal: lt.reduce((a, b) => a + b, 0) }
}

console.log(JSON.stringify(await measure(20), null, 2))
console.log(JSON.stringify(await measure(50), null, 2))
console.log(JSON.stringify(await measure(100), null, 2))
await page.evaluate(() => localStorage.removeItem('yj.woListPageSize.admin'))
await task.finish({ keep: [] })

