// 2026-12-01 生产过程菜单隐藏 —— round-03:换包后功能页是否正常(防 chunk 404/白屏)
const OUT = 'C:/Users/vigna/ego/hide-prod-process-20261201'
const task = await taskSpace('hide-prod-process-20261201')
const page = task.page('p1')

const routes = ['#/panelx/list/WO_REPORT_LIST', '#/panelx/list/WO_MIXING_LIST', '#/panelx/list/WO_COMPLETION_LIST']
const report = []
for (const r of routes) {
  await page.goto('http://127.0.0.1:8090/' + r, { timeout: 60000 })
  await page.waitForTimeout(6000)
  const one = await page.evaluate(() => ({
    hash: location.hash,
    text: (document.querySelector('.app-main, .el-main, main, body')?.innerText || '').replace(/\s+/g, ' ').slice(0, 160),
    failed: performance.getEntriesByType('resource')
      .filter((e) => e.responseStatus && e.responseStatus >= 400)
      .map((e) => e.name + ':' + e.responseStatus),
    rows: document.querySelectorAll('.el-table__row').length,
  }))
  report.push({ route: r, ...one })
}
console.log(JSON.stringify(report, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: OUT + '/round-03.png' })
await task.finish({ keep: [] })
