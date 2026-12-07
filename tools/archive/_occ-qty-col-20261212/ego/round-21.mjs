const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER?docNo=YJ-20261111-06', { timeout: 90000 })
await page.waitForTimeout(9000)

const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y, { label: '打开分批送料' })
await page.waitForTimeout(4500)

const tbl = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('分批送料'))
  if (!d) return { err: 'no dialog' }
  const ths = [...d.querySelectorAll('.el-table__header th')].map((t) => txt(t))
  const rows = [...d.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => txt(td)))
  return { title: txt(d.querySelector('.el-dialog__title')), ths, rows }
})
console.log(JSON.stringify({
  title: tbl.title,
  headers: tbl.ths,
  rows: (tbl.rows || []).map((r) => ({
    行号: r[1], 物料: r[2], 金蝶未入库: r[10], 占用数量: r[11], 可送上限: r[12], 状态: r[17],
  })),
}, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-21-occ-col-proof.png' })
