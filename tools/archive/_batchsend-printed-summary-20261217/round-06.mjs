const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER?docNo=YJ-20261210-07', { timeout: 30000 })
await page.waitForFunction(
  () => document.body.innerText.includes('YJ-20261210-07') && document.querySelectorAll('.el-table').length > 0,
  undefined,
  { timeout: 30000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 60),
  body: (document.body.innerText || '').slice(0, 1200),
})), null, 2))
