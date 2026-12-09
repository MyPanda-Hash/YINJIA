// round-08:已提交单(第2锅,还剩0.6)底栏「继续下一锅」→ 回未完成模式;半成品称重页冒烟
const task = await taskSpace('mix-batch-20261209')
const page = await task.newPage()
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN', { timeout: 30000 })
await page.waitForTimeout(3000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.evaluate(() => {
  const h = [...document.querySelectorAll('.mm-grp-head')].find((x) => (x.textContent || '').includes('已完成'))
  if (h) h.click()
})
await page.waitForTimeout(1000)
await page.evaluate(() => { const cs = document.querySelectorAll('.mm-doc.is-done'); if (cs[1]) cs[1].click() })
await page.waitForTimeout(3000)
out.doc2 = await page.evaluate(() => ({
  head: ([...document.querySelectorAll('.mp-card')][0] || {}).innerText || '',
  foot: (document.querySelector('.mp-foot') || {}).innerText || '',
}))
// 点「继续下一锅」
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.mp-foot button')].find((x) => (x.textContent || '').includes('继续下一锅'))
  if (b) b.click()
})
await page.waitForTimeout(3000)
out.afterContinue = await page.evaluate(() => ({
  hash: location.hash,
  card: ([...document.querySelectorAll('.mp-card')][1] || {}).innerText || '',
}))

// 半成品称重页冒烟(第 1 锅的单)
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=PL2612090001&from=mix', { timeout: 30000 })
await page.waitForTimeout(3000)
out.semi = await page.evaluate(() => ({
  hash: location.hash,
  card: ([...document.querySelectorAll('.sd-kv')].slice(0, 6).map((k) => (k.innerText || '').replace(/\s+/g, ' '))),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-08.png', fullPage: true })
await task.finish({ keep: [] })
