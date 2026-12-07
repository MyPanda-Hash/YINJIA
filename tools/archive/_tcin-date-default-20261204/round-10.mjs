const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')

// 测试账套(8090 当前登录就是 YJ_TEST):新增一张空白草稿 → 看申请人日期是否自动=当天 → 保存为草稿
const clickByText = async (text) => page.evaluate((text) => {
  const els = [...document.querySelectorAll('button, .el-button, a, div, span')]
  const hit = els.filter((el) => el.children.length === 0 && (el.textContent || '').trim() === text)
  const el = hit.find((x) => x.closest('button, .el-button')) || hit[0]
  if (!el) return false
  ;(el.closest('button, .el-button') || el).click()
  return true
}, text)

console.log('click 新增: ' + (await clickByText('新增')))
await page.waitForTimeout(6000)

const afterAdd = await page.evaluate(() => {
  const rail = [...document.querySelectorAll('.dsr-no')].map((el) => (el.textContent || '').trim())
  const inputs = [...document.querySelectorAll('.q-date-in input')].slice(0, 3).map((i) => i.value)
  const head = (document.querySelector('[class*="as-title"], .as-docno') || {}).textContent || ''
  return { railTop: rail.slice(0, 3), dateInputs: inputs, head: head.replace(/\s+/g, ' ').trim().slice(0, 60) }
})
console.log('after add: ' + JSON.stringify(afterAdd))

// 保存为草稿
console.log('click 保存为草稿: ' + (await clickByText('保存为草稿')))
await page.waitForTimeout(7000)
const afterSave = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll('.q-date-in input')].slice(0, 3).map((i) => i.value)
  const rail = [...document.querySelectorAll('.dsr-no')].map((el) => (el.textContent || '').trim())
  const toast = [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim())
  return { dateInputs: inputs, railTop: rail.slice(0, 3), toast }
})
console.log('after save: ' + JSON.stringify(afterSave))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/vigna/ego/tcin-date-20261204/round-10-newsave.png' })
