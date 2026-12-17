const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.click('loc=role:button[name="YINJIA-MES·测试库"]')
await page.click('loc=role:menuitem[name="YINJIA-MES"]')
await page.waitForSelector('input[placeholder="请输入该账套的登录密码"]', { timeout: 15000 })
await page.fill('input[placeholder="请输入该账套的登录密码"]', '123456')
await page.click('loc=role:button[name="切换并重新登录"]')
await page.waitForFunction(
  () => !document.querySelector('.el-dialog') && document.body.innerText.includes('YINJIA-MES'),
  undefined,
  { timeout: 30000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  top: (document.body.innerText || '').slice(0, 160),
})), null, 2))
