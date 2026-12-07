const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.waitForTimeout(500)
const clicked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].filter((b) => (b.textContent || '').replace(/\s+/g, '').startsWith('打印') && b.offsetParent)
  if (btns[0]) btns[0].click()
  return btns.map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim())
})
await page.waitForTimeout(800)
const menus = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu, .el-dropdown-menu__item, .el-popper, li')]
  .filter((e) => e.offsetParent)
  .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim())
  .filter((t) => t && t.length < 40)
  .slice(0, 40))
console.log('clicked', JSON.stringify(clicked))
console.log('menus', JSON.stringify(menus))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-02.png' })
