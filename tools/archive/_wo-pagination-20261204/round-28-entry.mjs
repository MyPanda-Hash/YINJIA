// 进入页面各阶段耗时 + 翻页「点下去到看见新内容」的墙钟
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 60000 })
await page.waitForTimeout(1200)
// 用轮询记录「行出现」「日期格出现」的时刻(从 navigationStart 算)
const marks = await page.evaluate(async () => {
  const waitFor = async (fn, limit = 20000) => {
    const t0 = performance.now()
    while (performance.now() - t0 < limit) {
      if (fn()) return Math.round(performance.now())
      await new Promise((r) => setTimeout(r, 40))
    }
    return null
  }
  const rowsAt = await waitFor(() => document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length > 0)
  const dpAt = await waitFor(() => document.querySelectorAll('.dp-plan, .dp-out-fill').length > 0)
  const pagerAt = await waitFor(() => !!document.querySelector('.el-pagination'))
  return { rowsAt, dpAt, pagerAt }
})
console.log('进入: ' + JSON.stringify(marks))
const res = await page.evaluate(() => performance.getEntriesByType('resource')
  .filter((e) => /\/api\//.test(e.name))
  .map((e) => ({ api: e.name.split('/api')[1], start: Math.round(e.startTime), ms: Math.round(e.duration) }))
  .sort((a, b) => a.start - b.start).slice(0, 12))
console.log('接口: ' + JSON.stringify(res))

// 翻页:点下去 → 第一行内容变化 的墙钟
const flip = await page.evaluate(async () => {
  const firstNo = () => (document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row')[0]?.querySelector('td .el-link')?.textContent || '').trim()
  const before = firstNo()
  const t0 = performance.now()
  ;[...document.querySelectorAll('.el-pager li.number')].find((li) => li.textContent.trim() === '2')?.click()
  while (performance.now() - t0 < 8000) {
    if (firstNo() && firstNo() !== before) return { ms: Math.round(performance.now() - t0), from: before, to: firstNo() }
    await new Promise((r) => setTimeout(r, 16))
  }
  return { ms: null, from: before, to: firstNo() }
})
console.log('翻页(墙钟): ' + JSON.stringify(flip))
await task.finish({ keep: [] })
