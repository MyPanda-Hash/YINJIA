const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.fill('.el-dialog input[type=password]', '123456')
await page.click('text="切换并重新登录"')
await page.waitForTimeout(5000)
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4000)
const st = await page.evaluate(() => ({
  factory: (document.body.innerText || '').slice(0, 40),
  rows: [...document.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 5),
  tail: (document.body.innerText || '').slice(-600),
}))
console.log(JSON.stringify(st, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-26-catalog-yj.png', fullPage: false })
