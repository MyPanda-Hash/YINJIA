// 第 4 轮:品质监控(来料品质流程监控)取数 + 截图 —— 本次造数批次 20261129
const task = await taskSpace('qc-e2e-20261201')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/qc/flowMonitor', { timeout: 60000 })
await page.waitForTimeout(8000)

const dump = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  return {
    hash: location.hash,
    head: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
    hits: rows.filter((t) => t.includes('20261129') || t.includes('YJ-XH-002') || t.includes('IJ-2026-11-0027')),
    rowCount: rows.length,
  }
})
console.log(JSON.stringify(dump, null, 2).slice(0, 3000))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-e2e-20261201/round-20-flowmonitor.png' })
