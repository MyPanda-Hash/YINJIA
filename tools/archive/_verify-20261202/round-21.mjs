const task = await taskSpace('verify-20261202')
const page = task.page('p1')
// 关掉提示类弹窗
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.el-message-box button, .el-dialog button')].find(x => (x.textContent||'').trim() === '取消')
    if (b) b.click()
  })
  await page.waitForTimeout(400)
}
// 带入检验项目
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button, span')].find(x => (x.textContent||'').trim().includes('带入检验项目'))
  if (b) b.click()
})
await page.waitForTimeout(1800)
console.log(JSON.stringify(await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-dialog, .el-message-box')].map(d => (d.textContent||'').replace(/\s+/g,' ').trim().slice(0,200)),
  buttons: [...document.querySelectorAll('.el-dialog button, .el-message-box button')].map(b => (b.textContent||'').trim()).filter(Boolean),
  toasts: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-3),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-21-items.png' })
