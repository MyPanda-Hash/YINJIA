const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.click('text="提交审批"')
await page.waitForTimeout(2500)
const st = await page.evaluate(() => ({
  bodyTail: (document.body.innerText || '').slice(-500),
  dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300)),
}))
console.log(JSON.stringify(st, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-12-submit.png', fullPage: false })
