const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.click('loc=role:button[name="YINJIA-MES"]')
await page.click('loc=role:menuitem[name="YINJIA-MES·测试库"]')
await page.waitForFunction(
  () => document.body.innerText.includes('测试库') || location.hash.includes('/login') || document.body.innerText.includes('采购订单'),
  undefined,
  { timeout: 25000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  factoryText: document.querySelector('.el-dropdown, .factory-btn, header')?.innerText || '',
  body: (document.body.innerText || '').slice(0, 800),
})), null, 2))
console.log(await page.snapshot())
