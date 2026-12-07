const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find(x => (x.textContent||'').trim() === '审核')
  if (b) b.click()
})
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.el-message-box button, .el-dialog button')].find(x => (x.textContent||'').trim() === '确认审核')
  if (b) b.click()
})
await page.waitForTimeout(3000)
console.log(JSON.stringify(await page.evaluate(() => ({
  toasts: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-4),
  dialogs: [...document.querySelectorAll('.el-message-box, .el-dialog')].filter(d => d.offsetParent !== null).map(d => (d.textContent||'').replace(/\s+/g,' ').trim().slice(0,180)),
  body: (document.body.textContent||'').replace(/\s+/g,' ').trim().slice(-260),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-25-audited2.png' })
