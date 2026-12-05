const task = await taskSpace('merge-pick-returned-col-20261208')
const page = task.page('p1')
const state = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  return {
    hash: location.hash,
    hasLogin: !!document.querySelector('input[placeholder*="账号"]'),
    title: (document.querySelector('.pl-title, .page-title, h2')?.textContent || '').slice(0, 60),
    buttons: [...document.querySelectorAll('button')].map((b) => norm(b.textContent)).filter(Boolean).slice(0, 60),
    tableRows: document.querySelectorAll('tbody tr').length,
    dialogsVisible: [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).length,
  }
})
console.log(JSON.stringify(state, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-returned-col-20261208/round-02.png' })
await task.finish({ keep: [] })
