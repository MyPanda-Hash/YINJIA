// 生产工单:选日期后「清空」应回到全量(清空 = 不带日期条件)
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

// 打开面板 → 近 7 天
await page.evaluate(() => {
  const ed = document.querySelector('.wol-query .el-date-editor')
  for (const t of ['mousedown', 'mouseup', 'click']) ed.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }))
})
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-picker-panel__shortcut')].find((e) => (e.textContent || '').includes('7 天'))
  if (t) t.click()
})
await page.waitForTimeout(3000)
console.log('选近7天后: ' + JSON.stringify(await read()))

// 用真实鼠标点 clear 图标(Element Plus 的 clear 在 hover 后显示)
try { await page.hover('.wol-query .el-date-editor') } catch (e) { console.log('hover skip: ' + e.message) }
await page.waitForTimeout(600)
const vis = await page.evaluate(() => {
  const i = document.querySelector('.wol-query .el-range__close-icon')
  if (!i) return 'no-icon'
  const cs = getComputedStyle(i)
  return { visibility: cs.visibility, display: cs.display, opacity: cs.opacity, cls: i.className }
})
console.log('clear 图标: ' + JSON.stringify(vis))
try {
  await page.click('.wol-query .el-range__close-icon', { force: true })
  console.log('真实点击 clear: ok')
} catch (e) { console.log('click clear fail: ' + e.message) }
await page.waitForTimeout(3000)
console.log('清空后: ' + JSON.stringify(await read()))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-07.png' })
await task.finish({ keep: [] })
