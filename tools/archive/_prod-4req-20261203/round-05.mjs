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

await page.goto('http://localhost:5173/#/prod/plan/workOrderBoard', { timeout: 30000 })
await page.waitForTimeout(6000)
await page.evaluate(() => {
  const el = [...document.querySelectorAll('.wb-line')].find((x) => (x.innerText || '').includes('1号车间'))
  if (el) el.click()
})
await page.waitForTimeout(3500)
const board = await page.evaluate(() => ({
  unf: document.querySelectorAll('.wb-unf').length,
  total: (document.querySelector('.wb-total') || {}).innerText,
  totalRects: (() => { const el = document.querySelector('.wb-total'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } })(),
  rows: document.querySelectorAll('.el-table__body tr').length,
}))
console.log('BOARD:', JSON.stringify(board, null, 2))
await shot('v2-board-total')

await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 30000 })
await page.waitForTimeout(6000)
// 近30天快捷档
const quick = await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && (x.textContent || '').trim() === '近30天')
  if (el) { el.click(); return true }
  return false
})
console.log('quick 近30天 clicked:', quick)
await page.waitForTimeout(5000)
const btn = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.innerText || '').includes('筛选：'))
  if (!b) return null
  const r = b.getBoundingClientRect()
  return { text: b.innerText.trim(), x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
})
console.log('filter button:', JSON.stringify(btn))
if (btn) await page.mouse.click(btn.x, btn.y, { label: '打开筛选' })
await page.waitForTimeout(1500)
const pop = await page.evaluate(() => ({
  groupTexts: [...document.querySelectorAll('.wol-filter-group')].map((x) => (x.innerText || '').replace(/\s+/g, ' ')),
  hit: (document.querySelector('.wol-filter-hit') || {}).innerText,
  rows: document.querySelectorAll('.el-table__body tr').length,
}))
console.log('FILTER POP:', JSON.stringify(pop, null, 2))
await shot('v2-wo-list-filter')

await page.goto('http://localhost:5173/#/panelx/list/ROUTE', { timeout: 30000 })
await page.waitForTimeout(6000)
const route = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  return {
    hasRail: !!rail,
    railText: rail ? (rail.innerText || '').replace(/\s+/g, ' ').slice(0, 400) : null,
    head: [...document.querySelectorAll('.doc-select-rail thead th')].map((x) => (x.innerText || '').trim()),
    railRows: [...document.querySelectorAll('.doc-select-rail tbody tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ')).slice(0, 12),
    active: (document.querySelector('.doc-select-rail tbody tr.active') || {}).innerText,
  }
})
console.log('ROUTE RAIL:', JSON.stringify(route, null, 2))
await shot('v2-route-rail')
