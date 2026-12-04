const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(3500)
await page.click('text="弃审"')
await page.waitForTimeout(1500)
let st = await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300)),
}))
console.log('after click: ' + JSON.stringify(st))
if (st.dialogs.length) {
  const clicked = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.el-dialog button, .el-message-box button')]
    const b = btns.find((x) => /确认|确定/.test((x.textContent || '').trim()) && !/取消/.test((x.textContent || '').trim()))
    if (b) { b.click(); return (b.textContent || '').trim() }
    return ''
  })
  console.log('clicked=' + clicked)
  await page.waitForTimeout(3500)
}
const out = await page.evaluate(() => ({
  links: [...document.querySelectorAll('.qr-doclinks .qr-doclink-in')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  status: (document.body.innerText || '').match(/检验数据记录（自制）\s*▶\s*(\S+)/)?.[1] || '',
  tail: (document.body.innerText || '').slice(-260),
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-17-unaudit.png', fullPage: false })
