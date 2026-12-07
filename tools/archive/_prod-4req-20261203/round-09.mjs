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
const readState = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body tr')]
  const heads = [...document.querySelectorAll('.el-table__header th')].map((x) => (x.innerText || '').trim())
  const idx = heads.lastIndexOf('生产状态')
  const btn = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('筛选：'))
  return {
    rows: rows.length,
    btn: btn ? btn.innerText.trim().replace(/\s+/g, ' ') : '',
    statuses: [...new Set(rows.map((tr) => { const tds = tr.querySelectorAll('td'); return tds[idx] ? tds[idx].innerText.trim() : '?' }))],
  }
})
const clickByText = async (selector, label) => {
  const b = await page.evaluate(({ selector, label }) => {
    const el = [...document.querySelectorAll(selector)].find((x) => (x.innerText || '').trim() === label)
    if (!el) return null
    const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
  }, { selector, label })
  if (b) await page.mouse.click(b.x, b.y, { label: '点' + label })
  return !!b
}

await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.reload({ timeout: 30000 })
await page.waitForTimeout(6000)
await page.evaluate(() => { const i = document.querySelector('.wol-query input'); if (i) i.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
await page.waitForTimeout(1200)
await clickByText('.el-picker-panel__sidebar *', '近 30 天')
await page.waitForTimeout(4500)
await clickByText('button', '筛选：全部 ▾')
await page.waitForTimeout(1000)
console.log('open1', JSON.stringify(await readState()))
await clickByText('.wol-filter-pop .el-radio-button', '未排产')
await page.waitForTimeout(2000)
console.log('unscheduled', JSON.stringify(await readState()))
// 弹层仍开着（trigger=click，点内部不关闭）⇒ 直接点已排产
await page.waitForTimeout(300)
await clickByText('.wol-filter-pop .el-radio-button', '已排产')
await page.waitForTimeout(2000)
console.log('scheduled', JSON.stringify(await readState()))
await shot('v2-filter-scheduled')
// 再叠加 工单状态=已完工（应只剩 完工，不含未排产）
await clickByText('.wol-filter-pop .el-radio-button', '已完工')
await page.waitForTimeout(2000)
console.log('scheduled+done', JSON.stringify(await readState()))
await shot('v2-filter-scheduled-done')
// 清空筛选
await clickByText('.wol-filter-pop button', '清空筛选')
await page.waitForTimeout(2000)
console.log('cleared', JSON.stringify(await readState()))

