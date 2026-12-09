/**
 * round-03.mjs —— 把明细表滚进视野再取证(2026-12-09)。
 * 上一轮 table.scrollIntoView 没动:页面是内层容器滚动。这里逐级找「可滚动祖先」并把它的
 * scrollTop 调到明细表的 offsetTop,再截图。
 */
const task = await taskSpace('qc-skip-audit-20261209')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/qc-skip-audit-20261209'

await page.goto('http://127.0.0.1:8091/#/panelx/list/QC_INSP', { timeout: 60000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row, tr')]
  const target = rows.find((r) => (r.textContent || '').includes('IJ-2026-12-0008'))
  if (target) (target.querySelector('td') || target).click()
})
await page.waitForTimeout(1500)

const scrollInfo = await page.evaluate(() => {
  const tables = [...document.querySelectorAll('table')]
  const t = tables.find((tb) => (tb.textContent || '').includes('送检数量') && (tb.textContent || '').includes('不合格'))
  if (!t) return { found: false }
  const out = []
  let el = t.parentElement
  for (let i = 0; i < 8 && el; i++, el = el.parentElement) {
    const cs = getComputedStyle(el)
    out.push({
      cls: (el.className || '').toString().slice(0, 60),
      sh: el.scrollHeight, ch: el.clientHeight,
      ov: cs.overflowY,
    })
  }
  return { found: true, chain: out }
})
console.log('SCROLLCHAIN ' + JSON.stringify(scrollInfo))

const moved = await page.evaluate(() => {
  const tables = [...document.querySelectorAll('table')]
  const t = tables.find((tb) => (tb.textContent || '').includes('送检数量') && (tb.textContent || '').includes('不合格'))
  if (!t) return 'no-table'
  // 找最近的可滚动祖先(overflowY auto/scroll 且 scrollHeight > clientHeight)
  let el = t.parentElement
  for (let i = 0; i < 10 && el; i++, el = el.parentElement) {
    const cs = getComputedStyle(el)
    if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 4) {
      const box = el.getBoundingClientRect()
      const tb = t.getBoundingClientRect()
      el.scrollTop += (tb.top - box.top) - 60
      return { scrolled: el.className.toString().slice(0, 60), scrollTop: el.scrollTop, max: el.scrollHeight }
    }
  }
  return 'no-scrollable-ancestor'
})
console.log('MOVED ' + JSON.stringify(moved))
await page.waitForTimeout(800)
await page.screenshot({ path: `${OUT}/round-07-insp-detail.png` })
console.log('DONE')
