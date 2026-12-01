// round-01:打开采购订单列表,确认登录态与「合单生单」入口
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 })
await page.waitForTimeout(5000)

const state = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const inputs = [...document.querySelectorAll('input')].map((i) => i.placeholder || '')
  const btns = [...document.querySelectorAll('button')].map(txt).filter(Boolean)
  const rows = [...document.querySelectorAll('.el-table__body tbody tr')].length
  return { hash: location.hash, title: document.title, inputs, btns: btns.slice(0, 60), tableRows: rows }
})
console.log(JSON.stringify(state, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  }
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-01.png' })
console.log('shot saved')
