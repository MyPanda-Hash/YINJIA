// round-20:8090 上按客户那张单截图(关键字 + 点「查询」按钮,别依赖 Enter)
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

const typed = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { ok: false }
  const inp = dlg.querySelector('input[placeholder*="关键字"]')
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, 'YJ-20261024-03')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  const btn = [...dlg.querySelectorAll('.mpd-bar button')].find((b) => (b.textContent || '').includes('查询'))
  if (!btn) return { ok: false, why: 'no query btn' }
  btn.click()
  return { ok: true }
})
await page.waitForTimeout(6000)
const rows = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const trs = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  return {
    dialog: true,
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    lines: trs.map((tr) => {
      const tds = [...tr.children]
      const texts = tds.map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
      const tail = texts.slice(-8)
      return { 行号: tail[0], 物料编码: tail[1], 物料名称: tail[2], 数量: tail[5], 剩余: tail[6], 状态: tail[7], rowspan: tds[tds.length - 1].getAttribute('rowspan') }
    }),
  }
})
console.log(JSON.stringify({ typed, rows }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-20.png' })
