const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.fill('input[placeholder="请输入登录账号"]', 'admin')
await page.fill('input[placeholder="请输入登录密码"]', '123456')
await page.click('loc=css:.el-select:has-text("YINJIA-MES")')
await page.waitForSelector('loc=css:.el-select-dropdown__item', { timeout: 15000 })
console.log(JSON.stringify(await page.evaluate(() => ({
  options: [...document.querySelectorAll('.el-select-dropdown__item')].map((el) => el.textContent.trim()),
})), null, 2))
console.log(await page.snapshot())
