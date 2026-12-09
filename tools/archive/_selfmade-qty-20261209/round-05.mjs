const task = await taskSpace('selfmade-qty-20261209')
const page = task.page('p2')
await page.goto('http://127.0.0.1:8090/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
const s = await page.evaluate(() => ({
  hash: location.hash,
  ths: [...document.querySelectorAll('.sme-table th')].map((t) => (t.textContent || '').trim()),
  qtyCol: document.querySelectorAll('td.sme-qty').length,
}))
console.log(JSON.stringify(s, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-05-8090-new.png' })
