// round-17:按客户那张单验收 —— 关键字 YJ-20261103-06(惠州市冠霖实业)逐行状态 + 截图
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

const typed = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { ok: false, why: 'no dialog' }
  const inp = dlg.querySelector('input[placeholder*="关键字"]')
  if (!inp) return { ok: false, why: 'no keyword input' }
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, 'YJ-20261103-06')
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
  const rows = trs.map((tr) => {
    const tds = [...tr.children]
    const texts = tds.map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
    return { cells: texts, status: texts[texts.length - 1], rowspan: tds[tds.length - 1].getAttribute('rowspan') }
  })
  return {
    dialog: true,
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    docNos: [...new Set(rows.map((r) => r.cells.find((t) => /^YJ-[0-9]/.test(t || ''))).filter(Boolean))],
    rows,
  }
})
const flat = state.dialog
  ? state.rows.map((r) => {
      const c = r.cells
      // 合并列会让 td 变少:行号/物料编码/名称/规格/单位/数量/剩余/状态 = 行内最后 8 格
      const tail = c.slice(-8)
      return { 行号: tail[0], 物料编码: tail[1], 物料名称: tail[2], 数量: tail[5], 剩余: tail[6], 状态: tail[7], rowspan: r.rowspan }
    })
  : []
console.log(JSON.stringify({ typed, sum: state.sum, docNos: state.docNos, lines: flat }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-17.png' })
