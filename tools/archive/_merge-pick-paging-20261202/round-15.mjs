// round-15:状态列改为**按行**——找客户截图那张单(YJ-20261103-06 惠州市冠霖实业),
//          逐行读「行号 / 物料编码 / 剩余数量 / 状态」,确认不再是"一格盖整单"
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(4000)

// 选一张已审核单 → 生单▼ → 合单生单
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('tr')].filter((tr) => /已审核/.test(tr.textContent || '') && /\d{4}-\d{2}-\d{2}/.test(tr.textContent || ''))
  if (rows[0]) { const td = rows[0].querySelector('td'); if (td) td.click() }
})
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((el) => ((el.querySelector('.act-name') || {}).textContent || '').trim() === '生单')
  const c = g && g.querySelector('.tb-caret')
  if (c) c.click()
})
await page.waitForTimeout(900)
await page.evaluate(() => {
  const t = [...document.querySelectorAll('.tb-menu .ctx-item')].find((el) => (el.textContent || '').trim() === '合单生单')
  if (t) t.click()
})
await page.waitForTimeout(6000)

// 用关键字定位那张单
const typed = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { ok: false, why: 'no dialog' }
  const inp = dlg.querySelector('input[placeholder*="关键字"]')
  if (!inp) return { ok: false, why: 'no keyword input' }
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, 'YJ-20261103-06')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }))
  return { ok: true }
})
await page.waitForTimeout(6000)

const state = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  const cell = (tr, i) => ((tr.children[i] || {}).textContent || '').replace(/\s+/g, ' ').trim()
  // 每个状态标签属于哪一行(按行读,不再合并)
  const out = rows.map((tr) => ({
    docNo: cell(tr, 2),
    lineNo: cell(tr, 6),
    code: cell(tr, 7),
    left: cell(tr, 12),
    status: cell(tr, 13),
  }))
  // 状态格的 rowspan 数(全 1 = 没合并)
  const spans = [...dlg.querySelectorAll('.el-table__body tbody tr')].map((tr) => {
    const td = tr.children[13]
    return td ? Number(td.getAttribute('rowspan') || 1) : null
  })
  return { dialog: true, rows: out, statusRowspans: spans, sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim() }
})
console.log(JSON.stringify({ typed, state }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-15.png' })
