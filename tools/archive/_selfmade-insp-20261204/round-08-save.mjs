const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.click('loc=role:button[name="保存"]')
await page.waitForTimeout(4000)
const state = await page.evaluate(() => ({
  bodyTail: (document.body.innerText || '').slice(-600),
}))
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-08-saved.png', fullPage: false })
