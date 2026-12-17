const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.click('loc=role:button[name="YINJIA-MES"]')
await page.waitForSelector('loc=css:.el-dialog', { timeout: 15000 })
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  dialogs: [...document.querySelectorAll('.el-dialog')].map((d) => (d.innerText || '').slice(0, 500)),
})), null, 2))
console.log(await page.snapshot())
