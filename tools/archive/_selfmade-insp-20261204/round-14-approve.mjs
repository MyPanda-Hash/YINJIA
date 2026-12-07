const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.click('text="审批通过"')
await page.waitForTimeout(2500)
let st = await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 400)),
  bodyTail: (document.body.innerText || '').slice(-260),
}))
console.log('after click: ' + JSON.stringify(st, null, 2))
if (st.dialogs.length) {
  const hasConfirm = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.el-dialog button, .el-message-box button')]
    const b = btns.find((x) => /确认|确定|通过/.test((x.textContent || '').trim()) && !/取消/.test((x.textContent || '').trim()))
    if (b) { b.click(); return (b.textContent || '').trim() }
    return ''
  })
  console.log('clicked dialog btn: ' + hasConfirm)
  await page.waitForTimeout(3500)
  st = await page.evaluate(() => ({
    dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 400)),
    bodyTail: (document.body.innerText || '').slice(-400),
  }))
}
console.log(JSON.stringify(st, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-14-approved.png', fullPage: false })
