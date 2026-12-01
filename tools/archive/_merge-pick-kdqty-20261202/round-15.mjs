// round-15:回归复核 —— 全新打开选单窗,第 1 页数据是否正常(round-13 那段默认页截到 0 行,要排除是本次改动引起)
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 })
await page.waitForTimeout(7000)

await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const group = [...document.querySelectorAll('.tb-group')].find((g) => txt(g).startsWith('生单'))
  ;(group?.querySelector('.tb-caret') || group)?.click()
  await sleep(900)
  const mergeEl = [...document.querySelectorAll('body *')].find((el) => txt(el) === '合单生单')
  mergeEl?.click()
  await sleep(4000)
})

const first = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
  return {
    sum: txt(box.querySelector('.mpd-sum') || {}),
    keyword: box.querySelector('input[placeholder*="关键字"]')?.value || '',
    rows: box.querySelectorAll('.el-table__body tbody tr').length,
    tableText: txt(box.querySelector('.el-table__body') || {}).slice(0, 120),
    consoleErrors: window.__errs || null,
  }
})
console.log('first open: ' + JSON.stringify(first, null, 2))

// 再等 3 秒看是否只是慢
await page.waitForTimeout(3000)
const later = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
  return { sum: txt(box.querySelector('.mpd-sum') || {}), rows: box.querySelectorAll('.el-table__body tbody tr').length }
})
console.log('after +3s: ' + JSON.stringify(later))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-15-default.png' })
console.log('shot saved')
