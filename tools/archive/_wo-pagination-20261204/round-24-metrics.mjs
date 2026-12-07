// 用 CDP Performance 指标拆:翻页一下 = 脚本 / 样式 / 布局 各多少
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(9000)
await page.cdp('Performance.enable', {})
const pick = (m) => Object.fromEntries(m.metrics.filter((x) => /TaskDuration|ScriptDuration|LayoutDuration|RecalcStyleDuration|LayoutCount|RecalcStyleCount|JSHeapUsedSize/.test(x.name)).map((x) => [x.name, x.value]))
const before = pick(await page.cdp('Performance.getMetrics', {}))
await page.evaluate(() => {
  window.__lt = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)) }).observe({ entryTypes: ['longtask'] })
  ;[...document.querySelectorAll('.el-pager li.number')].find((li) => li.textContent.trim() === '2')?.click()
})
await page.waitForTimeout(3000)
const after = pick(await page.cdp('Performance.getMetrics', {}))
const d = {}
for (const k of Object.keys(after)) d[k] = Math.round((after[k] - before[k]) * (k.endsWith('Count') ? 1 : 1000)) / (k.endsWith('Count') ? 1 : 1000)
console.log('翻页耗时(秒 / 次): ' + JSON.stringify(d, null, 2))
console.log('长任务: ' + JSON.stringify(await page.evaluate(() => window.__lt)))
console.log('表格行数/列数: ' + JSON.stringify(await page.evaluate(() => ({
  bodyRows: document.querySelectorAll('.el-table__body-wrapper tbody tr').length,
  fixedTables: document.querySelectorAll('.el-table__fixed, .el-table__fixed-right').length,
  th: document.querySelectorAll('th').length,
  dpCells: document.querySelectorAll('.dp-plan, .dp-out-fill').length,
}))))
await task.finish({ keep: [] })
