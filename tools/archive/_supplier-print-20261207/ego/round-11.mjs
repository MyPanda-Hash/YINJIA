const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
// 关掉上一轮误触打开的打印弹窗
await page.evaluate(() => {
  const btn = document.querySelector('.el-dialog__headerbtn, .el-dialog__close')
  if (btn) btn.click()
})
await page.waitForTimeout(800)
await page.click('.tb-caret', { label: 'open print dropdown' })
await page.waitForTimeout(1000)
console.log(JSON.stringify(await page.evaluate(() => {
  const g = document.querySelector('.tb-group')
  return {
    hasGift: document.body.innerText.includes('合单送货单'),
    groupHtml: g ? g.outerHTML.slice(0, 900) : null,
    menuText: (document.querySelector('[class*="tb-menu"], .tb-drop, .act-menu')?.innerText || '').replace(/\s+/g, ' ').trim(),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-11.png' })
