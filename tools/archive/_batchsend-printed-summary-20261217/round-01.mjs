const task = await createTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForFunction(
  () => document.querySelector('input[placeholder*="账号"], .el-table, .el-menu'),
  undefined,
  { timeout: 20000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  inputs: [...document.querySelectorAll('input')].slice(0, 12).map((i) => i.placeholder || i.name || i.type),
  body: (document.body.innerText || '').slice(0, 1200),
})), null, 2))
console.log(await page.snapshot())
