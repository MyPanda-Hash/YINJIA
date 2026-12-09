const task = await taskSpace('selfmade-qty-20261209')
const pages = await task.pages()
let page
if (pages.some((p) => p.label === 'p2')) page = task.page('p2')
else { page = await task.newPage() }
await page.goto('http://127.0.0.1:8090/#/rd/selfmadeEntry', { timeout: 45000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
const s = await page.evaluate(() => ({
  hash: location.hash,
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
  ths: [...document.querySelectorAll('.sme-table th')].map((t) => (t.textContent || '').trim()),
  loggedIn: !!document.querySelector('.sme-table'),
}))
console.log(JSON.stringify(s, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_selfmade-qty-20261209/round-05-8090.png' })
