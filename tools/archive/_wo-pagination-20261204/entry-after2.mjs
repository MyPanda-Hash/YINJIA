const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
const entry = async (tag) => {
  await page.goto('http://localhost:5173/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 60000 })
  await page.waitForTimeout(1200)
  const marks = await page.evaluate(async () => {
    const waitFor = async (fn, limit = 12000) => {
      const t0 = performance.now()
      while (performance.now() - t0 < limit) { if (fn()) return Math.round(performance.now()); await new Promise((r) => setTimeout(r, 40)) }
      return null
    }
    return {
      rowsAt: await waitFor(() => document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length > 0),
      dpAt: await waitFor(() => document.querySelectorAll('.dp-plan, .dp-out-fill').length > 0),
    }
  })
  console.log(tag + ': ' + JSON.stringify(marks))
  return marks
}
await entry('新版(渐进渲染)')
await task.finish({ keep: [] })

