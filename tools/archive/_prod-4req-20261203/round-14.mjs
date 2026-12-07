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
await page.goto('http://localhost:5173/#/panelx/form/WO_REPORT?operationName=%E6%96%B0%E5%A2%9E%E6%B5%81%E7%A8%8B', { timeout: 30000 })
await page.reload({ timeout: 30000 })
await page.waitForTimeout(7000)
const add = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === '新增数据'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })
if (add) await page.mouse.click(add.x, add.y, { label: '新增明细行' })
await page.waitForTimeout(1200)
const cell = async (i) => page.evaluate((i) => {
  const td = document.querySelectorAll('.el-table__body tr')[0].querySelectorAll('td')[i]
  const r = td.getBoundingClientRect()
  return { x: Math.round(r.x + 20), y: Math.round(r.y + r.height / 2) }
}, i)
// 工单号
const c1 = await cell(1)
await page.mouse.click(c1.x, c1.y, { label: '点工单号' })
await page.waitForTimeout(500)
await page.keyboard.type('GD-2026-11-0012', { delay: 40 })
await page.waitForTimeout(1500)
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((x) => (x.innerText || '').trim()).filter(Boolean).slice(0, 10))
console.log('options:', JSON.stringify(opts))
if (opts.length) {
  const ob = await page.evaluate(() => { const o = [...document.querySelectorAll('.el-select-dropdown__item')].find((x) => (x.innerText || '').includes('GD-2026-11-0012')); if (!o) return null; const r = o.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })
  if (ob) await page.mouse.click(ob.x, ob.y, { label: '选工单号' })
} else {
  await page.keyboard.press('Enter')
}
await page.waitForTimeout(800)
// 工单行号
const c3 = await cell(3)
await page.mouse.click(c3.x, c3.y, { label: '点工单行号' })
await page.waitForTimeout(300)
await page.keyboard.press('Control+A')
await page.keyboard.type('3', { delay: 60 })
await page.keyboard.press('Tab')
await page.waitForTimeout(2500)
const result = await page.evaluate(() => {
  const tr = document.querySelectorAll('.el-table__body tr')[0]
  const tds = [...tr.querySelectorAll('td')]
  const val = (i) => { const inp = tds[i] && tds[i].querySelector('input'); return inp ? inp.value : (tds[i] ? (tds[i].innerText || '').trim() : '') }
  return {
    工单号: val(1), 工单行号: val(3), 产品编码: val(4), 产品名称: val(5), 产品规格: val(6), 工序: (tds[7].innerText || '').trim(), 生产线: (tds[10].innerText || '').trim(),
    disabled: [4, 5, 6].map((i) => { const inp = tds[i] && tds[i].querySelector('input'); return inp ? inp.disabled : null }),
  }
})
console.log('ROW RESULT:', JSON.stringify(result, null, 2))
await shot('v2-report-form-filled')
