// 拆分渲染成本:50 行/页 时,日期列「显示 15 天 / 7 天 / 隐藏」各自翻页长任务
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
const KEY = 'yj.dayPlanView.admin'

const measure = async (label, prefs) => {
  await page.goto('http://localhost:5173/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
  await page.waitForTimeout(1200)
  await page.evaluate(([k, v]) => { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k) }, [KEY, prefs])
  await page.goto('http://localhost:5173/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
  await page.waitForTimeout(7000)
  const before = await page.evaluate(() => {
    window.__lt = []
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)) })
      .observe({ entryTypes: ['longtask'] })
    return {
      rows: document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length,
      th: document.querySelectorAll('.el-table__header-wrapper thead th').length,
      dateCells: document.querySelectorAll('.dp-plan, .dp-out-fill').length,
    }
  })
  await page.click('.el-pager li.number:nth-child(2)')
  await page.waitForTimeout(3000)
  const lt = await page.evaluate(() => window.__lt)
  return { label, ...before, flip: lt.reduce((a, b) => a + b, 0), longtasks: lt }
}

console.log(JSON.stringify(await measure('日期 15 天', { shown: true, range: [], days: 15 }), null, 2))
console.log(JSON.stringify(await measure('日期 7 天', { shown: true, range: [], days: 7 }), null, 2))
console.log(JSON.stringify(await measure('日期列隐藏', { shown: false, range: [], days: 15 }), null, 2))
await page.evaluate((k) => localStorage.removeItem(k), KEY)
await task.finish({ keep: [] })
