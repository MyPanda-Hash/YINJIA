// round-01:打开扫码混料列表,看登录态/工厂选择
const task = await taskSpace('mix-batch-20261209')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN', { timeout: 30000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type, val: i.value })),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 12),
  selects: [...document.querySelectorAll('.el-select')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 600),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-01.png' })
await task.finish({ keep: [] })
