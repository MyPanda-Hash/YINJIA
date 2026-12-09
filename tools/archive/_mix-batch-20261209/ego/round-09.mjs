// round-09:还剩 0.6kg 时,已提交单底栏出现「继续下一锅」→ 点击回到未完成(第 3 锅 0.6kg)
const task = await taskSpace('mix-batch-20261209')
const page = await task.newPage()
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN/doc?docNo=PL2612090002', { timeout: 30000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
out.doc = await page.evaluate(() => ({
  foot: (document.querySelector('.mp-foot') || {}).innerText || '',
  lines: [...document.querySelectorAll('.mp-line')].map((l) => (l.innerText || '').replace(/\s+/g, ' ').trim()),
}))
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mp-foot button')].find((x) => (x.textContent || '').includes('继续下一锅'))
  if (b) b.click()
})
await page.waitForTimeout(3000)
out.after = await page.evaluate(() => ({
  hash: location.hash,
  card: ([...document.querySelectorAll('.mp-card')][1] || {}).innerText || '',
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-09.png', fullPage: true })
await task.finish({ keep: [] })
