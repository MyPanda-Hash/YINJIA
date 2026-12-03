const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/prod/plan/workOrderCreate', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r03-create-page.png', fullPage: true })
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type, cls: i.className.slice(0, 40) })).slice(0, 25),
  selects: [...document.querySelectorAll('.el-select')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)).slice(0, 12),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 25),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 900),
})), null, 2))
