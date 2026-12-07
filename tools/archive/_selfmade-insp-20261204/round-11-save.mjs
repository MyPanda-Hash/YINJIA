const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.click('text="保存"')
await page.waitForTimeout(4000)
console.log(JSON.stringify(await page.evaluate(() => ({
  bodyTail: (document.body.innerText || '').slice(-700),
})), null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-11-saved.png', fullPage: false })
