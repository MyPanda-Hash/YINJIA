// 第二轮:展开左栏 → 品质管理 > 来料品质,取证「不合格品处理单(来料)」;并确认 智能供应链 > 采购管理 里已无「特采单」
const task = await taskSpace('qc-menu-fix-20261201')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(4000)

// 展开侧栏(折叠态只有图标,没有文字)
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button, .el-icon, i, span')]
  const collapse = btns.find((b) => (b.getAttribute && (b.getAttribute('class') || '').includes('collapse')) )
  if (collapse) collapse.click()
})
await page.waitForTimeout(1200)

const clickText = async (text) => {
  const ok = await page.evaluate((t) => {
    const els = [...document.querySelectorAll('.el-menu .el-sub-menu__title, .el-menu .el-menu-item')]
    const el = els.find((e) => (e.textContent || '').replace(/\s+/g, ' ').trim() === t)
    if (!el) return false
    el.click()
    return true
  }, text)
  await page.waitForTimeout(900)
  return ok
}

console.log('品质管理=' + (await clickText('品质管理')))
console.log('来料品质=' + (await clickText('来料品质')))
console.log('智能供应链=' + (await clickText('智能供应链')))
console.log('采购管理=' + (await clickText('采购管理')))
console.log('单据=' + (await clickText('单据')))

const nav = await page.evaluate(() => ({
  hash: location.hash,
  items: [...document.querySelectorAll('.el-menu .el-sub-menu__title, .el-menu .el-menu-item')]
    .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean),
}))
console.log(JSON.stringify(nav, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-menu-fix-20261201/round-02-nav.png' })
