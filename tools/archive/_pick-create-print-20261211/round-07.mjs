const task = await taskSpace('pick-create-print-20261211')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_PICK_CREATE', { timeout: 30000 })
await page.waitForTimeout(4000)
const view = await page.evaluate(() => {
  const box = document.querySelector('.mp-gen .el-checkbox')
  const sub = document.querySelector('.mp-sub')
  const hint = document.querySelector('.mp-hint')
  const inp = box && box.querySelector('input')
  return {
    hash: location.hash,
    title: ((document.querySelector('.mp-title') || {}).textContent || '').trim(),
    sub: ((sub || {}).textContent || '').trim(),
    hint: ((hint || {}).textContent || '').trim(),
    checkbox: ((box || {}).textContent || '').trim(),
    checkedClass: !!box && box.classList.contains('is-checked'),
    checkedInput: !!inp && inp.checked,
  }
})
console.log(JSON.stringify(view, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(600)
  }
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/pick-create-print-20261211/round-07.png' })
console.log('shot ok')
