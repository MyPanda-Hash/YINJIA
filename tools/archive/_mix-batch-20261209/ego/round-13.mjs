// round-13:混料记录左列表:同一配料批次号的两条记录(第1/2锅)+ 换批次后的新号(第3锅)
const task = await taskSpace('mix-batch-20261209')
const page = await task.newPage()
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 30000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const out = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.mr-doc')].slice(0, 5).map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim()),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-13.png', fullPage: true })
await task.finish({ keep: [] })
