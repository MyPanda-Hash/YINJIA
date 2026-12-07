const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const clicked = await page.evaluate(() => {
  const span = [...document.querySelectorAll('span.act-name')].find((e) => (e.textContent || '').trim() === '打印')
  if (!span) return 'no-span'
  const main = span.closest('.tb-main') || span
  main.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return (main.outerHTML || '').slice(0, 200)
})
await page.waitForTimeout(800)
const menus = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item, .el-dropdown-menu, .el-popper li, .el-popper')]
  .filter((e) => e.offsetParent)
  .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim())
  .filter((t) => t && t.length < 50)
  .slice(0, 30))
console.log('clicked', clicked)
console.log('menus', JSON.stringify(menus))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-04.png' })
