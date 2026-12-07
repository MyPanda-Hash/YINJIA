// 生产工单:①进入不预填日期范围(已由 round-02 验);②快捷档选日期仍然生效;③清空回全量
const task = await taskSpace('wo-no-default-range-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 40000 })
await page.waitForTimeout(6000)

const read = () => page.evaluate(() => {
  const q = document.querySelector('.wol-query')
  const inputs = q ? [...q.querySelectorAll('.el-date-editor input')].map((i) => i.value) : []
  return {
    dateInputs: inputs,
    count: (document.querySelector('.wol-count')?.textContent || '').replace(/\s+/g, ' ').trim(),
    rows: document.querySelectorAll('.el-table__body-wrapper tbody tr').length,
  }
})
console.log('进入页面: ' + JSON.stringify(await read()))

// 打开日期控件 → 点快捷档「近7天」
await page.click('.wol-query .el-date-editor')
await page.waitForTimeout(800)
const shortcutHit = await page.evaluate(() => {
  const els = [...document.querySelectorAll('.el-picker-panel__shortcut')]
  const t = els.find((e) => (e.textContent || '').includes('近7天'))
  if (t) { t.click(); return els.map((e) => (e.textContent || '').trim()) }
  return null
})
console.log('快捷档: ' + JSON.stringify(shortcutHit))
await page.waitForTimeout(3000)
console.log('选近7天后: ' + JSON.stringify(await read()))

// 清空(悬停出清除按钮后点它)
await page.evaluate(() => {
  const ed = document.querySelector('.wol-query .el-date-editor')
  if (ed) ed.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
})
await page.waitForTimeout(600)
const cleared = await page.evaluate(() => {
  const icon = document.querySelector('.wol-query .el-range__close-icon')
  if (icon) { icon.click(); return true }
  return false
})
console.log('点到清除按钮: ' + cleared)
await page.waitForTimeout(3000)
console.log('清空后: ' + JSON.stringify(await read()))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-03.png' })
await task.finish({ keep: [] })
