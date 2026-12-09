// round-08:看当前页面状态(打印层/对话框)
const task = await taskSpace('supplier-delivery-note-20261215')
const page = task.page('p1')
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
const st = await page.evaluate(() => ({
  url: location.href,
  hasPrintHost: !!document.getElementById('yj-print-host'),
  bodyClasses: document.body.className,
  text: (document.body.innerText || '').slice(0, 300).replace(/\s+/g, ' '),
  msgs: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
  btn: (() => { const b = [...document.querySelectorAll('.sdn-printbar .el-button')].pop(); return b ? { text: (b.textContent || '').trim(), disabled: !!b.disabled } : null })(),
}))
console.log(JSON.stringify(st, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-delivery-note-20261215/round-08-state.png' })
