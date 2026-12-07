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
const logs = []
const readState = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body tr')]
  const heads = [...document.querySelectorAll('.el-table__header th')].map((x) => (x.innerText || '').trim())
  const idx = heads.lastIndexOf('生产状态')
  const btn = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('筛选：'))
  return {
    rows: rows.length,
    btn: btn ? btn.innerText.trim().replace(/\s+/g, ' ') : '',
    statuses: [...new Set(rows.map((tr) => { const tds = tr.querySelectorAll('td'); return tds[idx] ? tds[idx].innerText.trim() : '?' }))],
    inputs: [...document.querySelectorAll('.wol-query input')].map((i) => i.value).filter(Boolean).slice(0, 4),
  }
})
const clickBy = async (selector, includes) => {
  const b = await page.evaluate(({ selector, includes }) => {
    const el = [...document.querySelectorAll(selector)].find((x) => (x.innerText || '').replace(/\s+/g, ' ').includes(includes))
    if (!el) return null
    const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), text: (el.innerText || '').trim() }
  }, { selector, includes })
  if (b) await page.mouse.click(b.x, b.y, { label: '点' + includes })
  return b
}

await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.reload({ timeout: 30000 })
await page.waitForTimeout(8000)
console.log('loaded', JSON.stringify(await readState()))
const inputPos = await page.evaluate(() => {
  const i = document.querySelector('.wol-query input')
  if (!i) return null
  const r = i.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
})
if (inputPos) await page.mouse.click(inputPos.x, inputPos.y, { label: '打开日期范围' })
await page.waitForTimeout(1500)
console.log('quick click:', JSON.stringify(await clickBy('.el-picker-panel__shortcut, .el-picker-panel__sidebar *', '近 30 天')))
await page.waitForTimeout(5000)
console.log('after quick', JSON.stringify(await readState()))
console.log('open filter:', JSON.stringify(await clickBy('button', '筛选：')))
await page.waitForTimeout(1200)
console.log('pop visible:', await page.evaluate(() => {
  const p = document.querySelector('.wol-filter-pop')
  return p ? { display: getComputedStyle(p).display, vis: getComputedStyle(p).visibility, text: (p.innerText || '').replace(/\s+/g, ' ') } : null
}))
console.log('pick 未排产:', JSON.stringify(await clickBy('.wol-filter-pop .el-radio-button', '未排产')))
await page.waitForTimeout(2000)
console.log('unscheduled', JSON.stringify(await readState()))
console.log('pick 已排产:', JSON.stringify(await clickBy('.wol-filter-pop .el-radio-button', '已排产')))
await page.waitForTimeout(2000)
console.log('scheduled', JSON.stringify(await readState()))
await shot('v2-filter-scheduled')
console.log('pick 已完工:', JSON.stringify(await clickBy('.wol-filter-pop .el-radio-button', '已完工')))
await page.waitForTimeout(2000)
console.log('scheduled+done', JSON.stringify(await readState()))
await shot('v2-filter-scheduled-done')
console.log('clear:', JSON.stringify(await clickBy('.wol-filter-pop button', '清空筛选')))
await page.waitForTimeout(2000)
console.log('cleared', JSON.stringify(await readState()))
