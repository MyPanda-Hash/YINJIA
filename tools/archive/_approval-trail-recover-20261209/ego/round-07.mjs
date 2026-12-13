const task = await taskSpace('yinjia-prod-approval-fix-20261209')
const page = task.page('p1')
await page.waitForTimeout(500)
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  btnLabels: [...document.querySelectorAll('button')].map((b) => (b.innerText || '').trim()).filter((t) => t.includes('审批') || t.includes('审核') || t.includes('提交')),
})), null, 2))

const clicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => (b.innerText || '').includes('审批情况'))
  if (!btn) return false
  btn.click()
  return true
})
console.log('clicked=' + clicked)
await page.waitForTimeout(4500)
console.log(JSON.stringify(await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-dialog, .el-drawer, .el-overlay-dialog')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 300)),
  messages: [...document.querySelectorAll('.el-message, .el-message-box, .el-notification')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 200)),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/yinjia-prod-approval-fix-20261209/round-07.png' })
