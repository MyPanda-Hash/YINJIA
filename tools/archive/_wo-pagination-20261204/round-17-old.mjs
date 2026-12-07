// 基线(HEAD 版 = 滚动加载):「刷新」(= 重渲染首屏 50 行)与「滚到底追加一批」的长任务耗时
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://localhost:5173/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(10000)
console.log('进入页面(旧版): ' + JSON.stringify(await page.evaluate(() => ({
  rows: document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length,
  loadmore: (document.querySelector('.wol-loadmore')?.textContent || '').replace(/\s+/g, ' ').trim(),
}))))

await page.evaluate(() => {
  window.__lt = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)) })
    .observe({ entryTypes: ['longtask'] })
  const btn = [...document.querySelectorAll('.wol-btns button')].find((b) => (b.textContent || '').trim() === '刷新')
  btn?.click()
})
await page.waitForTimeout(4000)
console.log('刷新(首屏 50 行): ' + JSON.stringify(await page.evaluate(() => ({ longtasks: window.__lt, rows: document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length }))))

await page.evaluate(() => {
  window.__lt = []
  const el = document.querySelector('.el-table__body-wrapper .el-scrollbar__wrap')
  if (el) el.scrollTop = el.scrollHeight
})
await page.waitForTimeout(4000)
console.log('滚到底追加一批: ' + JSON.stringify(await page.evaluate(() => ({ longtasks: window.__lt, rows: document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length }))))
await task.finish({ keep: [] })
