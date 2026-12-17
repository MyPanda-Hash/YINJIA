const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.waitForFunction(
  () => location.hash.includes('PU_ORDER') && document.body.innerText.includes('采购订单') && document.querySelectorAll('.el-table').length > 0,
  undefined,
  { timeout: 30000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  tables: document.querySelectorAll('.el-table').length,
  dialogs: document.querySelectorAll('.el-dialog').length,
  body: (document.body.innerText || '').slice(0, 3000),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/batchsend-printed-summary-20261217/pu-order.png' })
