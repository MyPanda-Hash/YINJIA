/**
 * round-04.mjs —— 明细表取证(缩放整页,让表头 + 明细同屏)(2026-12-09)。
 * 页面是「表头字段平铺 + 明细表格」,表头很高,原比例下明细落在折叠线以下;
 * 用 body zoom 缩到 60% 再截,能同时看到 不合格率 / 是否全部入库 两列的值。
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

// 缩放到 60%,并把明细表滚到视口中央
const r = await page.evaluate(() => {
  document.body.style.zoom = '0.6'
  const tables = [...document.querySelectorAll('table')]
  const t = tables.find((tb) => (tb.textContent || '').includes('送检数量') && (tb.textContent || '').includes('不合格'))
  if (!t) return 'no-table'
  const sc = document.querySelector('.portal-content')
  if (sc) {
    const box = sc.getBoundingClientRect()
    const tb = t.getBoundingClientRect()
    sc.scrollTop += (tb.top - box.top) - 40
  }
  return 'ok'
})
console.log('ZOOM ' + r)
await page.waitForTimeout(1000)
await page.screenshot({ path: `${OUT}/round-08-insp-detail-zoom.png` })

// 采购入库单同样的取证
await page.goto('http://127.0.0.1:8091/#/panelx/list/PURCHASE_IN', { timeout: 60000 })
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row, tr')]
  const target = rows.find((r) => (r.textContent || '').includes('PI-2026-12-0009'))
  if (target) (target.querySelector('td') || target).click()
})
await page.waitForTimeout(1500)
const r2 = await page.evaluate(() => {
  document.body.style.zoom = '0.6'
  const tables = [...document.querySelectorAll('table')]
  const t = tables.find((tb) => (tb.textContent || '').includes('实收数量'))
  if (!t) return 'no-table'
  const sc = document.querySelector('.portal-content')
  if (sc) {
    const box = sc.getBoundingClientRect()
    const tb = t.getBoundingClientRect()
    sc.scrollTop += (tb.top - box.top) - 40
  }
  return 'ok'
})
console.log('ZOOM2 ' + r2)
await page.waitForTimeout(1000)
await page.screenshot({ path: `${OUT}/round-09-pi-detail-zoom.png` })
console.log('DONE')
