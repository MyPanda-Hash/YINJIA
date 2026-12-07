const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.click('loc=role:button[name="切换语言"]')
await page.waitForTimeout(800)
const items = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item, .el-select-dropdown__item')]
  .filter((e) => e.offsetParent !== null)
  .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()))
console.log(JSON.stringify(items))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-19-lang.png', fullPage: false })
