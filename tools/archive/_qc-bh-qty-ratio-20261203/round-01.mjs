// round-01: 打到源码版 5173 的「不合格品处理单(制程)」纸面，确认登录态与当前单据
const task = await taskSpace('qc-bh-qty-ratio-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  hasLogin: !!document.querySelector('input[placeholder*="账号"]'),
  panelTitle: (document.querySelector('.approval-layout')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 400),
  topbar: (document.querySelector('.topbar, .app-topbar, header')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-01-open.png' })
