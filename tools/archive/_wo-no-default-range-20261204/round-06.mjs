// 生产工单 日期控件交互(用 DOM 派发事件打开面板):快捷档「近7天」应改变计数;清空回全量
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

const opened = await page.evaluate(() => {
  const ed = document.querySelector('.wol-query .el-date-editor')
  if (!ed) return 'no-editor'
  for (const t of ['mousedown', 'mouseup', 'click']) {
    ed.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }))
  }
  return 'dispatched'
})
await page.waitForTimeout(1500)
console.log('打开面板: ' + opened)
const panel = await page.evaluate(() => ({
  opened: !!document.querySelector('.el-picker-panel'),
  shortcuts: [...document.querySelectorAll('.el-picker-panel__shortcut')].map((e) => (e.textContent || '').trim()),
}))
console.log('面板: ' + JSON.stringify(panel))

const picked = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-picker-panel__shortcut')].find((e) => (e.textContent || '').includes('7 天'))
  if (!t) return false
  t.click()
  return true
})
console.log('点近7天: ' + picked)
await page.waitForTimeout(3500)
console.log('选近7天后: ' + JSON.stringify(await read()))

await page.evaluate(() => {
  const icon = document.querySelector('.wol-query .el-range__close-icon')
  if (icon) icon.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
})
await page.waitForTimeout(3500)
console.log('清空后: ' + JSON.stringify(await read()))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-06.png' })
await task.finish({ keep: [] })

