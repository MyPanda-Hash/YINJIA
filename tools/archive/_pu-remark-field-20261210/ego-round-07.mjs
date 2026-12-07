const task = await taskSpace('pu-line-remark-20261210')
const page = task.page('p1')

// 选一张行备注有值的单(YJ-20261121-08 两行都有「11/27,送303」),在左侧单据列表里点它
const clicked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('tr')]
  const target = rows.find((tr) => (tr.innerText || '').includes('YJ-20261121-08'))
  if (!target) return 'not-found'
  target.click()
  return 'clicked'
})
console.log('点单结果 =', clicked)
await page.waitForTimeout(6000)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const detail = await page.evaluate(() => {
  // 明细区:带「物料编码」表头的那个 el-table
  const tables = [...document.querySelectorAll('.el-table')]
  const dt = tables.find((t) => (t.querySelector('.el-table__header')?.innerText || '').includes('物料编码')
    && (t.querySelector('.el-table__header')?.innerText || '').includes('备注'))
  if (!dt) return { found: false, tables: tables.length }
  const heads = [...dt.querySelectorAll('.el-table__header th')].map((th) => (th.innerText || '').trim())
  const rows = [...dt.querySelectorAll('.el-table__body tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim()))
  const idx = heads.findIndex((h) => h === '备注')
  return {
    found: true,
    heads,
    备注列下标: idx,
    rows: rows.map((cells) => ({
      行号: cells[0], 物料编码: cells[1], 数量: cells[4], 备注: cells[idx],
    })),
  }
})
console.log(JSON.stringify(detail, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pu-line-remark-20261210/round-07.png' })
