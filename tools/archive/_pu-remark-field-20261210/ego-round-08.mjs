const task = await taskSpace('pu-line-remark-20261210')
const page = task.page('p1')

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const detail = await page.evaluate(() => {
  const tables = [...document.querySelectorAll('.el-table')]
  const dt = tables.find((t) => (t.querySelector('.el-table__header')?.innerText || '').includes('物料编码')
    && (t.querySelector('.el-table__header')?.innerText || '').includes('备注'))
  if (!dt) return { found: false }
  const clean = (s) => (s || '').replace(/[⇅▲▼]/g, '').replace(/\s+/g, '').trim()
  const heads = [...dt.querySelectorAll('.el-table__header th')].map((th) => clean(th.innerText))
  const tds = [...dt.querySelectorAll('.el-table__body tbody tr')]
    .filter((tr) => (tr.innerText || '').trim())
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim()))
  const idx = heads.indexOf('备注')
  return {
    found: true,
    heads,
    备注列下标: idx,
    表头数: heads.length, 首行格子数: tds[0]?.length,
    rows: tds.map((c) => ({ 行号: c[0], 物料编码: c[1], 数量: c[4], 备注: c[idx] })),
  }
})
console.log(JSON.stringify(detail, null, 2))

// 把明细表滚到最右,让「备注」列进入视野再截图
await page.evaluate(() => {
  const tables = [...document.querySelectorAll('.el-table')]
  const dt = tables.find((t) => (t.querySelector('.el-table__header')?.innerText || '').includes('物料编码'))
  const wrap = dt?.querySelector('.el-scrollbar__wrap, .el-table__body-wrapper')
  if (wrap) wrap.scrollLeft = wrap.scrollWidth
})
await page.waitForTimeout(800)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pu-line-remark-20261210/round-08.png' })
