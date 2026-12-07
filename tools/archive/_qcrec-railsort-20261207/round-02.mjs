const task = await taskSpace('qcrec-railsort-20261207')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(6000)

const dump = async (tag) => {
  const d = await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail')
    const sel = rail ? rail.querySelector('.dsr-sort') : null
    const rows = [...(rail ? rail.querySelectorAll('.dsr-grid tbody tr') : [])]
      .slice(0, 8)
      .map((tr) => [...tr.querySelectorAll('td')].slice(1, 3).concat([...tr.querySelectorAll('td')].slice(-1)).map((td) => (td.innerText || '').replace(/\s+/g, ' ').trim()))
    return {
      sortText: sel ? (sel.innerText || '').replace(/\s+/g, ' ').trim() : null,
      count: rail ? (rail.querySelector('.dsr-count-text')?.innerText || '').replace(/\s+/g, ' ').trim() : null,
      picked: rail ? (rail.querySelector('.dsr-picked')?.innerText || '').replace(/\s+/g, ' ').trim() : null,
      firstRows: rows,
      ls: Object.keys(localStorage).filter((k) => k.startsWith('mes_rail_sort_')).map((k) => k + '=' + localStorage[k]),
    }
  })
  console.log(tag, JSON.stringify(d, null, 2))
  return d
}

await dump('STEP-1(默认时间倒序)')

// 点开下拉(Element Plus 的 select 由 wrapper 触发)
await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  const w = rail.querySelector('.dsr-sort .el-select__wrapper')
  if (w) w.click()
})
await page.waitForTimeout(800)
const options = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((i) => (i.innerText || '').trim()))
console.log('OPTIONS', JSON.stringify(options))

await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  const t = items.find((i) => (i.innerText || '').includes('未处理优先'))
  if (t) t.click()
})
await page.waitForTimeout(5000)
await dump('STEP-2(切到未处理优先)')

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qcrec-railsort-20261207/round-02.png' })
console.log('screenshot done')
