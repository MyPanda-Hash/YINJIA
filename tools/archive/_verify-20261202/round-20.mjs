const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.el-message-box button, .el-dialog button')].find(x => (x.textContent||'').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(2000)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.el-message-box button, .el-dialog button')].find(x => (x.textContent||'').trim() === '确认审核')
  if (b) b.click()
})
await page.waitForTimeout(3000)
console.log(JSON.stringify(await page.evaluate(() => ({
  toasts: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-4),
  body: (document.body.textContent||'').replace(/\s+/g,' ').trim().slice(-400),
  dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map(d => (d.textContent||'').replace(/\s+/g,' ').trim().slice(0,200)),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-20-audited.png' })
