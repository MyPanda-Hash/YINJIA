// round-05: 后端修掉老系统"合计占位行"后的复验 + 关键字查询交互
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')
const waitFor = async (fn, timeoutMs = 20000, step = 400) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await page.evaluate(fn); if (v) return v } catch { /* 导航中 */ }
    await page.waitForTimeout(step)
  }
  return null
}

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 40000 })
await waitFor(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length > 0, 25000)
await page.waitForTimeout(900)

const snap = async (label) => {
  const s = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.mr-table .el-table__body tbody tr')]
    const grid = rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => ({
      span: td.getAttribute('rowspan') || '1',
      text: (td.innerText || '').replace(/\s+/g, ' ').trim(),
    })))
    const docCells = grid.map((r) => (r[0] ? r[0].text : '')) // 第一列的 rowspan>1 才有文本
    return {
      rowCount: rows.length,
      docGroups: grid.map((r) => r[0].span),
      docNos: docCells,
      firstGroup: grid.slice(0, 2),
      footer: ((document.querySelector('.mr-footer') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      total: ((document.querySelector('.mr-total') || {}).innerText || '').trim(),
      tags: [...document.querySelectorAll('.mr-table .el-tag')].map((t) => (t.innerText || '').trim()),
      diffKinds: [...document.querySelectorAll('.mr-table .mr-diff')].map((e) => e.className.replace('mr-diff ', '')),
    }
  })
  console.log('=== ' + label + '\n' + JSON.stringify(s, null, 2))
  return s
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }

await snap('全量列表(6 张单)')
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/round-05-all.png' })

// 关键字查询:输 PL2611170001 回车 ⇒ 只剩 1 张单、明细仍完整(2 行)
await page.evaluate(() => {
  const inp = document.querySelector('.mr-kw input')
  if (!inp) return false
  inp.value = 'PL2611170001'
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
  return true
})
await page.waitForTimeout(2500)
await snap('关键字 PL2611170001')
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/round-05-search.png' })

// 清空关键字 ⇒ 回到全量
await page.evaluate(() => {
  const inp = document.querySelector('.mr-kw input')
  inp.value = ''
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
})
await page.waitForTimeout(2200)
const back = await page.evaluate(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length)
console.log('清空后行数: ' + back)
await task.finish({ keep: [] })
