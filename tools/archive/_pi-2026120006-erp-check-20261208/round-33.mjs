// v22:直接走 /panelx/form/PU_ORDER?code=... 打开单据纸面,再从纸面生单
const task = await taskSpace('pi-shot-r33')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'
const DIR = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208'

await page.goto(`http://36.140.66.163:8090/#/panelx/form/PU_ORDER?code=${encodeURIComponent(PO)}`, { timeout: 45000 })
await page.waitForTimeout(15000)

const st = await page.evaluate(() => ({
  hash: location.hash,
  hasDoc: (document.body.textContent || '').includes('YJ-20261123-05'),
  buttons: [...document.querySelectorAll('button, .act-name')].map((b) => (b.textContent || '').replace(/\s+/g, '').trim()).filter(Boolean).slice(0, 30),
  bodyHead: (document.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 150),
}))
log('form state:', JSON.stringify(st).slice(0, 700))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: DIR + '/round-33-form.png' })
await task.finish({ keep: [] })
