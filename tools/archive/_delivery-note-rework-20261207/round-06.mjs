const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const clicked = await page.evaluate(() => {
  const group = [...document.querySelectorAll('.tb-group')].find((g) => (g.textContent || '').includes('打印'))
  if (!group) return 'no-group'
  group.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return (group.outerHTML || '').slice(0, 160)
})
await page.waitForTimeout(800)
const menu = await page.evaluate(() => ({
  short: [...document.querySelectorAll('*')].filter((e) => e.offsetParent && e.children.length === 0 && (e.textContent || '').trim())
    .map((e) => ({ tag: e.tagName, cls: String(e.className), text: (e.textContent || '').trim() }))
    .filter((x) => x.text.length <= 16 && /合单|打印|预览|导出|送货|材料码/.test(x.text)).slice(0, 20),
  tail: (document.body.innerText || '').slice(-500),
}))
console.log('clicked', clicked)
console.log('menu', JSON.stringify(menu, null, 1))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pick-main-material-20261104/delivery-round-06.png' })
