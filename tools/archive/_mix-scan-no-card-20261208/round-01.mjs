const task = await taskSpace('mix-scan-card-removal-20261208')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN?mobile=1', { timeout: 40000 })
await page.waitForTimeout(5500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => ({
  hash: location.hash,
  needLogin: !!document.body.innerText.includes('进入系统'),
  cardTitles: [...document.querySelectorAll('.mm-card .mm-sec')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
  groupTitles: [...document.querySelectorAll('.mm-grp-title')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
  doneRowButtons: [...document.querySelectorAll('.mm-doc-l5')].map((el) =>
    [...el.querySelectorAll('button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim())),
  bodyText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 700),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-scan-card-removal-20261208/round-01.png' })
