const task = await taskSpace('pu-line-remark-20261210')
const page = task.page('p1')

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

// 把明细表格的横向滚动条拖到最右,让「备注」列进视野
const scrolled = await page.evaluate(() => {
  const tables = [...document.querySelectorAll('.el-table')]
  const dt = tables.find((t) => (t.querySelector('.el-table__header')?.innerText || '').includes('物料编码'))
  if (!dt) return 'no-table'
  const wraps = [...dt.querySelectorAll('.el-scrollbar__wrap, .el-table__body-wrapper, .el-scrollbar__bar.is-horizontal')]
  let moved = []
  for (const el of wraps) {
    const before = el.scrollLeft
    el.scrollLeft = el.scrollWidth
    if (el.scrollWidth > el.clientWidth) moved.push(`${el.className.split(' ')[0]}:${before}->${el.scrollLeft}/${el.scrollWidth}`)
  }
  return moved
})
console.log('滚动 =', JSON.stringify(scrolled))
await page.waitForTimeout(1200)

// 读「备注」列在屏幕上的位置,确认真的可见
const box = await page.evaluate(() => {
  const tables = [...document.querySelectorAll('.el-table')]
  const dt = tables.find((t) => (t.querySelector('.el-table__header')?.innerText || '').includes('物料编码'))
  const ths = [...dt.querySelectorAll('.el-table__header th')]
  const th = ths.find((x) => (x.innerText || '').replace(/[⇅▲▼\s]/g, '') === '备注')
  if (!th) return null
  const r = th.getBoundingClientRect()
  return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), 可见: r.left >= 0 && r.left < window.innerWidth }
})
console.log('「备注」表头位置 =', JSON.stringify(box))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pu-line-remark-20261210/round-09.png' })
