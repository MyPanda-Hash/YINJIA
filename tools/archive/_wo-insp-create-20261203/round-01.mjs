const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/', { timeout: 60000 })
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r01-login.png' })
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type, value: i.value })),
  selects: [...document.querySelectorAll('.el-select, [class*=select]')].slice(0, 8).map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 12),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
})), null, 2))
