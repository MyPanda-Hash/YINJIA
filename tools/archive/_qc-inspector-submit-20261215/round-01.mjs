const task = await createTaskSpace('qc-inspector-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_INSP_REC', { timeout: 30000 })
await page.waitForTimeout(3000)
const state = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder || i.type).slice(0, 12),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30),
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
}))
console.log(JSON.stringify(state, null, 2))
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.waitForTimeout(500)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-inspector-20261215/round-01.png' })
