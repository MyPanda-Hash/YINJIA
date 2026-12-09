/**
 * round-02.mjs —— 取证第二轮(2026-12-09):
 *   ① 来料检验单 IJ-2026-12-0008 的明细表:不合格率 25% / 是否全部入库 是 / 合格数量 空;
 *   ② 采购入库单 PI-2026-12-0009 的明细:实收 120、不合格率 25%。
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

// 选中 IJ-2026-12-0008,然后把明细表滚进视野
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row, tr')]
  const target = rows.find((r) => (r.textContent || '').includes('IJ-2026-12-0008'))
  if (target) (target.querySelector('td') || target).click()
})
await page.waitForTimeout(1500)
const sheet = await page.evaluate(() => {
  // 明细区:找带「送检数量」表头的表格
  const tables = [...document.querySelectorAll('table')]
  const t = tables.find((tb) => (tb.textContent || '').includes('送检数量') && (tb.textContent || '').includes('不合格'))
  if (!t) return { found: false }
  const heads = [...t.querySelectorAll('thead th, thead td')].map((th) => (th.textContent || '').trim()).filter(Boolean)
  const rowCells = [...t.querySelectorAll('tbody tr')].slice(0, 3).map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()))
  t.scrollIntoView({ block: 'center' })
  return { found: true, heads, rowCells }
})
console.log('QC_INSP 明细 ' + JSON.stringify(sheet))
await page.waitForTimeout(800)
await page.screenshot({ path: `${OUT}/round-05-insp-detail.png` })

// ② 采购入库单
await page.goto('http://127.0.0.1:8091/#/panelx/list/PURCHASE_IN', { timeout: 60000 })
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row, tr')]
  const target = rows.find((r) => (r.textContent || '').includes('PI-2026-12-0009'))
  if (target) (target.querySelector('td') || target).click()
})
await page.waitForTimeout(1500)
const pi = await page.evaluate(() => {
  const tables = [...document.querySelectorAll('table')]
  const t = tables.find((tb) => (tb.textContent || '').includes('实收数量'))
  if (!t) return { found: false }
  const heads = [...t.querySelectorAll('thead th, thead td')].map((th) => (th.textContent || '').trim()).filter(Boolean)
  const rowCells = [...t.querySelectorAll('tbody tr')].slice(0, 3).map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()))
  t.scrollIntoView({ block: 'center' })
  return { found: true, heads, rowCells }
})
console.log('PURCHASE_IN 明细 ' + JSON.stringify(pi))
await page.waitForTimeout(800)
await page.screenshot({ path: `${OUT}/round-06-pi-detail.png` })
console.log('DONE')
