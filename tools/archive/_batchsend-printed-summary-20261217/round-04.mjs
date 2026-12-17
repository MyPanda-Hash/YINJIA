const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.click('text="YINJIA-MES"')
await page.click('loc=role:button[name="进入系统"]')
await page.waitForFunction(() => !location.hash.includes('/login'), undefined, { timeout: 25000 })
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForFunction(
  () => document.querySelector('.el-table') || document.querySelector('.el-empty'),
  undefined,
  { timeout: 25000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  body: (document.body.innerText || '').slice(0, 2000),
})), null, 2))
console.log(await page.snapshot())
