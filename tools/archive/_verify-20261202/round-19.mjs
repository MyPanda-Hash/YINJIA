const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.as-side-btn')].find(b => (b.textContent||'').trim() === '审核')
  if (btn) btn.click()
})
await page.waitForTimeout(1500)
console.log(JSON.stringify(await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map(d => (d.textContent||'').replace(/\s+/g,' ').trim().slice(0,300)),
  buttons: [...document.querySelectorAll('.el-dialog button, .el-message-box button')].map(b => (b.textContent||'').trim()).filter(Boolean),
  toasts: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-3),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-19-audit.png' })
