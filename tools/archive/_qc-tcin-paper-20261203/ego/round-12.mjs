// round-12: 诊断(是否还在纸面/列表,加载完没有)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

console.log('NOW:', JSON.stringify(await page.evaluate(() => ({
  href: location.href,
  hash: location.hash,
  body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 500),
  sheet: !!document.querySelector('.approval-sheet'),
  sideBtns: document.querySelectorAll('.as-side-btn').length,
}))))
await sleep(3000)
await page.reload()
await sleep(9000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('AFTER RELOAD:', JSON.stringify(await page.evaluate(() => ({
  href: location.href,
  sheet: !!document.querySelector('.approval-sheet'),
  sideBtns: [...document.querySelectorAll('.as-side-btn')].map((d) => (d.innerText || '').trim()),
  signRow: (document.querySelector('.q-signrow') || {}).innerText || '',
  body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300),
}))))
await page.screenshot({ path: shot('round-12-reload.png') })
console.log('DONE')
