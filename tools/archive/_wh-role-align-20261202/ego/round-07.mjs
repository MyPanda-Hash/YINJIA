// round-07.mjs —— 诊断:8090 组织架构角色点击为何不展开矩阵
const task = await taskSpace('wh-role-align-20261202')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/sys/org', { timeout: 40000 })
await page.waitForSelector('.org-col.roles .el-table__body tr', { timeout: 30000 })
await page.waitForTimeout(1500)
const before = await page.evaluate(() => ({
  hash: location.hash,
  rows: [...document.querySelectorAll('.org-col.roles .el-table__body tr')].map((r) => ({
    cls: r.className,
    text: (r.textContent || '').replace(/\s+/g, ' ').trim(),
  })),
  permBox: document.querySelectorAll('.perm-box').length,
}))
console.log('BEFORE', JSON.stringify(before, null, 2))

// 用 ego 的正规点击(按行文本定位,Playwright 子集:css + :has-text 终端)
let clickErr = null
try {
  await page.click('css=.org-col.roles .el-table__body tr:has-text("仓库管理")', { label: '选仓库管理' })
} catch (e) { clickErr = e.message }
await page.waitForTimeout(2500)
const after = await page.evaluate(() => ({
  permBox: document.querySelectorAll('.perm-box').length,
  permTable: document.querySelectorAll('.perm-table').length,
  head: (document.querySelector('.perm-head')?.textContent || '').replace(/\s+/g, ' ').trim(),
  currentRows: [...document.querySelectorAll('.org-col.roles .el-table__body tr.current-row')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()),
  msgs: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
}))
console.log('CLICK_ERR', clickErr)
console.log('AFTER', JSON.stringify(after, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) {}
try { await page.screenshot({ path: 'C:/YINJIA-main/tools/archive/_wh-role-align-20261202/_diag-org-8090.png' }) } catch (e) { console.log('shot: ' + e.message) }
