const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-dropdown-menu__item, .el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
  const it = items.find((e) => (e.textContent || '').trim() === 'YINJIA-MES')
  if (it) it.click()
})
await page.waitForTimeout(3500)
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(3500)
const st = await page.evaluate(() => ({
  url: location.href,
  factory: (document.querySelector('button')?.textContent || '').trim(),
  bodyTail: (document.body.innerText || '').slice(-1200),
  rows: [...document.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 5),
}))
console.log(JSON.stringify(st, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-24-catalog.png', fullPage: false })
