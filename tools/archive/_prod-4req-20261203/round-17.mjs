const task = await taskSpace('yinjia-4req-20261203')
const page = task.page('p1')
const shot = async (name) => {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  } catch (e) {}
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-4req-20261203/' + name + '.png' })
}
const cellPos = async (i) => page.evaluate((i) => {
  const tr = document.querySelectorAll('.el-table__body tr')[0]
  if (!tr) return null
  const td = tr.querySelectorAll('td')[i]
  if (!td) return null
  const r = td.getBoundingClientRect()
  return { x: Math.round(r.x + 20), y: Math.round(r.y + r.height / 2) }
}, i)
const clickCell = async (i, label) => { const p = await cellPos(i); if (p) await page.mouse.click(p.x, p.y, { label }); return !!p }
const pickOption = async (text) => {
  const o = await page.evaluate((text) => {
    const el = [...document.querySelectorAll('.el-select-dropdown__item')].find((x) => (x.innerText || '').trim() === text || (x.innerText || '').includes(text))
    if (!el) return null
    const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
  }, text)
  if (o) await page.mouse.click(o.x, o.y, { label: '选' + text })
  return !!o
}

await page.goto('http://localhost:5173/#/panelx/form/WO_REPORT?operationName=%E6%96%B0%E5%A2%9E%E6%B5%81%E7%A8%8B', { timeout: 30000 })
await page.reload({ timeout: 30000 })
await page.waitForTimeout(7000)
const add = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === '新增数据'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })
if (add) await page.mouse.click(add.x, add.y, { label: '新增明细行' })
await page.waitForTimeout(1200)
// 工单号
await clickCell(1, '点工单号')
await page.waitForTimeout(400)
await page.keyboard.type('GD-2026-11-0023-1', { delay: 40 })
await page.waitForTimeout(1800)
console.log('wo option:', await pickOption('GD-2026-11-0023-1'))
await page.waitForTimeout(700)
// 行号
await clickCell(3, '点工单行号')
await page.waitForTimeout(300)
await page.keyboard.press('Control+A')
await page.keyboard.type('1', { delay: 60 })
await page.keyboard.press('Tab')
await page.waitForTimeout(2000)
// 工序
await clickCell(7, '点工序')
await page.waitForTimeout(700)
const opOptions = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((x) => (x.innerText || '').trim()).filter(Boolean).slice(0, 12))
console.log('op options:', JSON.stringify(opOptions))
await pickOption('装箱')
await page.waitForTimeout(700)
// 报工数量
await clickCell(8, '点报工数量')
await page.waitForTimeout(300)
await page.keyboard.type('1', { delay: 60 })
await page.keyboard.press('Tab')
await page.waitForTimeout(1200)
const rowVals = await page.evaluate(() => {
  const tr = document.querySelectorAll('.el-table__body tr')[0]
  const tds = [...tr.querySelectorAll('td')]
  const val = (i) => { const inp = tds[i] && tds[i].querySelector('input'); return inp ? inp.value : (tds[i] ? (tds[i].innerText || '').trim() : '') }
  return { 工单号: tds[1].innerText.trim() || val(1), 行号: val(3), 产品编码: val(4), 产品名称: val(5), 产品规格: val(6), 工序: tds[7].innerText.trim(), 数量: val(8), 生产线: tds[10].innerText.trim() }
})
console.log('row:', JSON.stringify(rowVals))
// 打开保存下拉
const save = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === '保存')
  if (!b) return null
  const r = b.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
})
if (save) await page.mouse.click(save.x, save.y, { label: '保存下拉' })
await page.waitForTimeout(1200)
const menus = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item')].map((x) => (x.innerText || '').trim()).filter(Boolean))
console.log('save menu:', JSON.stringify(menus))
await shot('v2-test-report-row')
