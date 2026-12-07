const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER?docNo=YJ-20261203-06', { timeout: 90000 })
await page.waitForTimeout(9000)

const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y, { label: '打开分批送料' })
await page.waitForTimeout(4500)

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('分批送料'))
  if (!d) return { err: 'no dialog' }
  const ths = [...d.querySelectorAll('.el-table__header th')].map((t) => txt(t))
  const idx = (n) => ths.indexOf(n)
  const rows = [...d.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => txt(td)))
  return {
    title: txt(d.querySelector('.el-dialog__title')),
    rows: rows.map((r) => ({
      行号: r[1], 物料: r[2], 金蝶未入库: r[idx('金蝶未入库')],
      占用数量: r[idx('占用数量')], 可送上限: r[idx('可送上限')], 状态: r[idx('状态')],
      可勾: !!r[0],
    })),
  }
})
console.log(JSON.stringify(out, null, 2))

// 顺手点「确定生单」看后端是否仍拦(不改数据:被拦就不会生成;不拦则会建单 —— 所以只勾不可送的行,必被拦)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-23-occupied-still-blocked.png' })
