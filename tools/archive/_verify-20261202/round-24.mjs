const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.el-dialog button')].find(x => (x.textContent||'').trim() === '带入明细')
  if (b) b.click()
})
await page.waitForTimeout(1500)
// 保存
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find(x => (x.textContent||'').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(2200)
console.log(JSON.stringify(await page.evaluate(() => ({
  toasts: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-3),
  dialogs: [...document.querySelectorAll('.el-message-box, .el-dialog')].filter(d => d.offsetParent !== null).map(d => (d.textContent||'').replace(/\s+/g,' ').trim().slice(0,150)),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-24-saved.png' })
