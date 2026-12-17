const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.fill('input[placeholder="请输入该账套的登录密码"]', '123456')
await page.click('loc=role:button[name="切换并重新登录"]')
await page.waitForFunction(
  () => !document.querySelector('.el-dialog') && document.body.innerText.includes('采购订单'),
  undefined,
  { timeout: 30000 },
).catch(() => {})
await page.waitForFunction(
  () => document.body.innerText.includes('测试库') || document.body.innerText.includes('YJ-20261210-07'),
  undefined,
  { timeout: 15000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  top: (document.body.innerText || '').slice(0, 200),
  dialogs: document.querySelectorAll('.el-dialog').length,
})), null, 2))
