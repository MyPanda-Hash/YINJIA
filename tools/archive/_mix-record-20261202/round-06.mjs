// round-06: 截图带重试(上一轮撞上"导航未提交"),并完成关键字查询交互验证
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')
const waitFor = async (fn, timeoutMs = 25000, step = 400) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await page.evaluate(fn); if (v) return v } catch { /* 导航中 */ }
    await page.waitForTimeout(step)
  }
  return null
}
const shot = async (path, tries = 3) => {
  for (let i = 1; i <= tries; i++) {
    try {
      try {
        const w = await page.cdp('Browser.getWindowForTarget', {})
        if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
      } catch { /* 窗口恢复失败不影响截图 */ }
      await page.waitForTimeout(700)
      await page.screenshot({ path })
      console.log('screenshot ok: ' + path)
      return true
    } catch (e) {
      console.log(`screenshot retry ${i}/${tries}: ${e.message.split('\n')[0]}`)
      await page.waitForTimeout(2500)
    }
  }
  return false
}

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 40000 })
await waitFor(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length > 0)
await page.waitForTimeout(1500)

const rows = () => page.evaluate(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length)
console.log('全量行数: ' + await rows())
await shot('C:/Users/Lenovo/ego/mix-record-20261202/round-06-all.png')

// 关键字查询:PL2611170001 ⇒ 只剩 1 张单、明细 2 行(整张单完整)
await page.evaluate(() => {
  const inp = document.querySelector('.mr-kw input')
  inp.value = 'PL2611170001'
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
})
await page.waitForTimeout(2600)
const searched = await page.evaluate(() => ({
  rows: document.querySelectorAll('.mr-table .el-table__body tbody tr').length,
  total: (document.querySelector('.mr-total') || {}).innerText.trim(),
  footer: (document.querySelector('.mr-footer') || {}).innerText.replace(/\s+/g, ' ').trim(),
}))
console.log('关键字查询: ' + JSON.stringify(searched))
await shot('C:/Users/Lenovo/ego/mix-record-20261202/round-06-search.png')

// 清空 ⇒ 回到 6 张单
await page.evaluate(() => {
  const inp = document.querySelector('.mr-kw input')
  inp.value = ''
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
})
await page.waitForTimeout(2400)
console.log('清空后行数: ' + await rows())
await task.finish({ keep: [] })
