/**
 * round-07 — 查询页弹窗「标识卡」也带 kg（2026-12-11）
 *
 * 录入页预览 + 出纸层已在 round-01/03 验过；查询页弹窗走的是同一个 `labelRows`，这里点一次
 * 「打印二维码」把弹窗的真渲染读出来（**只看不打印、不保存**）。
 */
const OUT = 'D:/workspace/yinjia/_scratch/ego-selfmade-label-kg-20261211'
const task = await taskSpace('selfmade-label-kg-20261211')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/rd/selfmadeQuery', { timeout: 30000 })
await page.waitForTimeout(2500)

const hasRows = await page.evaluate(() => !!document.querySelector('.el-table__body tbody tr'))
const clicked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body tbody tr')]
  for (const row of rows) {
    const btn = [...row.querySelectorAll('button')].find((b) => (b.textContent || '').includes('打印二维码'))
    if (btn) { btn.click(); return true }
  }
  return false
})
await page.waitForTimeout(1200)
const dialog = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('标识卡'))
  if (!dlg) return null
  return {
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    rows: [...dlg.querySelectorAll('.smq-lblcard-row')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()),
    qrText: (dlg.querySelector('.smq-lblcard-text')?.textContent || '').trim(),
    buttons: [...dlg.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean),
  }
})
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  }
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: `${OUT}/round-07-query-dialog.png` })
console.log(JSON.stringify({ hasRows, clicked, dialog }, null, 2))
await page.evaluate(() => document.querySelector('.el-dialog__headerbtn')?.click())
await page.waitForTimeout(400)
await task.finish({ keep: [] })
console.log('RESULT: OK')
