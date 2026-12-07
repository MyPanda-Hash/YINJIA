// 生产工单分页:进入只有一页、翻页换行、日期格照常渲染、跨页勾选保留
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(9000)

const snap = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row')]
  return {
    pageRows: rows.length,
    firstNo: (rows[0]?.querySelector('td .el-link')?.textContent || '').trim(),
    total: (document.querySelector('.el-pagination__total')?.textContent || '').trim(),
    activePage: (document.querySelector('.el-pager li.is-active')?.textContent || '').trim(),
    pagerCount: document.querySelectorAll('.el-pager li.number').length,
    dateCells: document.querySelectorAll('.dp-plan, .dp-out-fill').length,
    count: (document.querySelector('.wol-count')?.textContent || '').replace(/\s+/g, ' ').trim(),
    checkedBoxes: document.querySelectorAll('.el-table__body-wrapper tbody tr .el-checkbox.is-checked').length,
  }
})
console.log('进入页面: ' + JSON.stringify(await snap()))

// 翻页长任务
await page.evaluate(() => {
  window.__lt = []
  const obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)) })
  obs.observe({ entryTypes: ['longtask'] })
})
await page.click('.el-pager li.number:nth-child(2)')
await page.waitForTimeout(2500)
console.log('第 2 页: ' + JSON.stringify(await snap()))
console.log('翻页长任务: ' + JSON.stringify(await page.evaluate(() => window.__lt)))

// 回到第 1 页勾一行 → 翻到第 2 页 → 再回第 1 页,勾选应还在(reserve-selection)
await page.click('.el-pager li.number:nth-child(1)')
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const tr = document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row')[0]
  const td = tr?.querySelectorAll('td')[3]   // 公司代码/工单行号附近,不是链接也不是日期格
  td?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
})
await page.waitForTimeout(800)
console.log('第 1 页勾一行后: ' + JSON.stringify(await snap()))
await page.click('.el-pager li.number:nth-child(2)')
await page.waitForTimeout(1200)
console.log('翻到第 2 页后: ' + JSON.stringify(await snap()))
await page.click('.el-pager li.number:nth-child(1)')
await page.waitForTimeout(1200)
console.log('再回第 1 页: ' + JSON.stringify(await snap()))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-13-pager.png' })
await task.finish({ keep: [] })
