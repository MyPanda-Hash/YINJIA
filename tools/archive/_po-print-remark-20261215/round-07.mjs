// round-07:读回备注格(上一步已经确定,只是读数脚本引用了 Node 变量报错)
const task = await taskSpace(16)
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => ({
  promptOpen: !!document.querySelector('.el-message-box'),
  remark: [...document.querySelectorAll('.pup .pup-remark')].map((s) => (s.textContent || '').trim()),
  cls: [...document.querySelectorAll('.pup .pup-remark')].map((s) => s.className),
  foot: (document.querySelector('.pup-foot') || {}).textContent || '',
})), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-print-remark-20261215/round-07-remark-filled.png' })
