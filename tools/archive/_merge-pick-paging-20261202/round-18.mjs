// round-18:混合状态的单(客户截图里的 YJ-20261024-03:有的行金蝶已收满、有的行还能送)
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

const typed = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { ok: false }
  const inp = dlg.querySelector('input[placeholder*="关键字"]')
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, 'YJ-20261024-03')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
  return { ok: true }
})
await page.waitForTimeout(6000)

const state = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const trs = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  const lines = trs.map((tr) => {
    const tds = [...tr.children]
    const texts = tds.map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
    const tail = texts.slice(-8)
    return {
      行号: tail[0], 物料编码: tail[1], 物料名称: tail[2], 数量: tail[5], 剩余: tail[6], 状态: tail[7],
      rowspan: tds[tds.length - 1].getAttribute('rowspan'),
    }
  })
  return {
    dialog: true,
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    lines,
    statusCount: lines.reduce((m, l) => { m[l.状态] = (m[l.状态] || 0) + 1; return m }, {}),
  }
})
console.log(JSON.stringify({ typed, state }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-18.png' })
