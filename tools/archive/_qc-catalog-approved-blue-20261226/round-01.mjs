const task = await createTaskSpace('qc-catalog-approved-blue-20261226')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_CATALOG', { timeout: 30000 })
await page.waitForSelector('body', { timeout: 15000 })
await page.waitForTimeout(2500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1200),
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, val: i.value, type: i.type })),
  selects: [...document.querySelectorAll('select')].map((s) => ({ val: s.value, text: s.innerText.slice(0, 200) })),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean).slice(0, 30),
})), null, 2))
