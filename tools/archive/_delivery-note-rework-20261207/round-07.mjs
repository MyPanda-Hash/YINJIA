const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
// 关掉上一次误开的单张打印弹窗
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')].filter((g) => (g.textContent || '').includes('打印'))
  for (const g of groups) {
    const caret = g.querySelector('.tb-caret')
    if (caret) caret.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  }
})
await page.waitForTimeout(800)
const menu = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent).map((d) => (d.querySelector('.el-dialog__title')?.textContent || '').trim())
  const items = [...document.querySelectorAll('*')].filter((e) => e.offsetParent && e.children.length === 0 && (e.textContent || '').trim())
    .map((e) => ({ tag: e.tagName, cls: String(e.className), text: (e.textContent || '').trim() }))
    .filter((x) => x.text.length <= 20 && /合单|打印|预览|导出|送货|材料码/.test(x.text)).slice(0, 25)
  return { dialogs, items }
})
console.log(JSON.stringify(menu, null, 1))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-07.png' })
