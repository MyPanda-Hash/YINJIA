// 生产工单 日期控件交互:点输入框 → 快捷档「近7天」→ 计数应变化;再清空 → 回全量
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

// 直接点输入框(触发 Element Plus 的 focus/popper)
await page.click('.wol-query .el-date-editor input')
await page.waitForTimeout(1200)
const panel = await page.evaluate(() => {
  const p = document.querySelector('.el-picker-panel')
  return {
    opened: !!p,
    shortcuts: [...document.querySelectorAll('.el-picker-panel__shortcut')].map((e) => (e.textContent || '').trim()),
  }
})
console.log('面板: ' + JSON.stringify(panel))

const picked = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-picker-panel__shortcut')].find((e) => (e.textContent || '').includes('近7天'))
  if (!t) return false
  t.click()
  return true
})
console.log('点近7天: ' + picked)
await page.waitForTimeout(3500)
console.log('选近7天后: ' + JSON.stringify(await read()))

// 清空:悬停后点 clear 图标
await page.evaluate(() => {
  const ed = document.querySelector('.wol-query .el-date-editor')
  if (ed) ed.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
  document.querySelectorAll('.wol-query .el-range__close-icon').forEach((i) => i.classList.remove('is-hidden'))
})
await page.waitForTimeout(500)
const cleared = await page.evaluate(() => {
  const icon = document.querySelector('.wol-query .el-range__close-icon')
  if (icon) { icon.click(); return true }
  return false
})
console.log('点清除: ' + cleared)
await page.waitForTimeout(3500)
console.log('清空后: ' + JSON.stringify(await read()))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-04.png' })
await task.finish({ keep: [] })
