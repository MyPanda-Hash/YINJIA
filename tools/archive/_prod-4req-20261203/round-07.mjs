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

await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.waitForTimeout(5000)
// 打开日期面板 → 点「近 30 天」
await page.evaluate(() => {
  const i = document.querySelector('.wol-query input')
  if (i) i.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
})
await page.waitForTimeout(1200)
const clicked = await page.evaluate(() => {
  const hit = [...document.querySelectorAll('.el-picker-panel__shortcut, .el-picker-panel__sidebar *')]
    .find((x) => (x.textContent || '').replace(/\s+/g, '') === '近30天')
  if (hit) { hit.click(); return hit.textContent.trim() }
  return null
})
console.log('clicked quick:', clicked)
await page.waitForTimeout(5000)
const state = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body tr')]
  const heads = [...document.querySelectorAll('.el-table__header th')].map((x) => (x.innerText || '').trim())
  const idx = heads.lastIndexOf('生产状态')
  return {
    rows: rows.length,
    heads: heads.slice(-5),
    idx,
    statuses: rows.map((tr) => { const tds = tr.querySelectorAll('td'); return tds[idx] ? tds[idx].innerText.trim() : '?' }).slice(0, 30),
  }
})
console.log('LIST:', JSON.stringify(state))
// 打开筛选 → 点「未排产」
const openFilter = async () => {
  const b = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('筛选：'))
    if (!btn) return null
    const r = btn.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
  })
  if (b) await page.mouse.click(b.x, b.y, { label: '打开筛选' })
  await page.waitForTimeout(1000)
}
await openFilter()
const pick = async (label) => {
  const b = await page.evaluate((lb) => {
    const el = [...document.querySelectorAll('.wol-filter-pop .el-radio-button')].find((x) => (x.innerText || '').trim() === lb)
    if (!el) return null
    const r = el.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
  }, label)
  if (b) await page.mouse.click(b.x, b.y, { label: '选择' + label })
  await page.waitForTimeout(2500)
  return !!b
}
const pickOk = await pick('未排产')
const afterUnsch = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body tr')]
  const heads = [...document.querySelectorAll('.el-table__header th')].map((x) => (x.innerText || '').trim())
  const idx = heads.lastIndexOf('生产状态')
  const btn = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('筛选：'))
  return { rows: rows.length, btn: btn ? btn.innerText.trim().replace(/\s+/g, ' ') : '', statuses: [...new Set(rows.map((tr) => { const tds = tr.querySelectorAll('td'); return tds[idx] ? tds[idx].innerText.trim() : '?' }))] }
})
console.log('UNSCHEDULED:', JSON.stringify({ pickOk, ...afterUnsch }))
await shot('v2-wo-list-unscheduled')
// 已排产
await openFilter()
const pick2 = await pick('已排产')
const afterSch = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body tr')]
  const heads = [...document.querySelectorAll('.el-table__header th')].map((x) => (x.innerText || '').trim())
  const idx = heads.lastIndexOf('生产状态')
  const btn = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('筛选：'))
  return { rows: rows.length, btn: btn ? btn.innerText.trim().replace(/\s+/g, ' ') : '', statuses: [...new Set(rows.map((tr) => { const tds = tr.querySelectorAll('td'); return tds[idx] ? tds[idx].innerText.trim() : '?' }))] }
})
console.log('SCHEDULED:', JSON.stringify({ pick2, ...afterSch }))
await shot('v2-wo-list-scheduled')
