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
await page.goto('http://localhost:5173/#/panelx/list/WO_REPORT_LIST', { timeout: 30000 })
await page.waitForTimeout(6000)
const info = await page.evaluate(() => {
  const heads = [...document.querySelectorAll('.el-table__header th')].map((x) => (x.innerText || '').trim())
  const rows = [...document.querySelectorAll('.el-table__body tr')].slice(0, 3).map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim()))
  const q = [...document.querySelectorAll('.fields .field label')].map((x) => (x.innerText || '').trim())
  const idx = heads.indexOf('产品名称')
  return { heads, idx, sample: rows.map((r) => idx >= 0 ? r[idx] : null), queryLabels: q }
})
console.log(JSON.stringify(info, null, 2))
await shot('v2-report-list-product-name')
