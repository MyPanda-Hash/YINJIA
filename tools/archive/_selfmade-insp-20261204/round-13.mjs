const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.click('text="确认提交审批"')
await page.waitForTimeout(3000)
const st = await page.evaluate(() => ({
  statusLine: (document.querySelector('.el-message')?.innerText || ''),
  bodyTail: (document.body.innerText || '').slice(-350),
  dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300)),
}))
console.log(JSON.stringify(st, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-13-submitted.png', fullPage: false })
