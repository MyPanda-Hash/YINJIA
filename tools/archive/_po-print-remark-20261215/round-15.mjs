// round-15:切「有金额」版式 → 备注列应收起、单价/小计出现(纸面本来就是另一张);再切回「无金额」
const task = await taskSpace(16)
const page = task.page('p1')
const clickFmt = async (label) => {
  await page.evaluate((lb) => {
    const radio = [...document.querySelectorAll('.pup-fmt .el-radio-button')]
      .find((b) => (b.textContent || '').trim() === lb)
    if (radio) radio.click()
  }, label)
  await page.waitForTimeout(2500)
}
await clickFmt('有金额')
console.log('amount:', JSON.stringify(await page.evaluate(() => {
  const dlg = document.querySelector('.pup')
  const table = dlg && dlg.querySelector('.el-table')
  return {
    title: (document.querySelector('.el-dialog__title') || {}).textContent || '',
    headers: table ? [...table.querySelectorAll('thead th .cell')].map((c) => (c.textContent || '').trim()) : [],
    remarkCells: dlg ? dlg.querySelectorAll('.pup-remark').length : -1,
    foot: (dlg && dlg.querySelector('.pup-foot') ? dlg.querySelector('.pup-foot').textContent : ''),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-print-remark-20261215/round-15-amount-fmt.png' })
await clickFmt('无金额')
console.log('noamount:', JSON.stringify(await page.evaluate(() => {
  const dlg = document.querySelector('.pup')
  const table = dlg && dlg.querySelector('.el-table')
  return {
    headers: table ? [...table.querySelectorAll('thead th .cell')].map((c) => (c.textContent || '').trim()) : [],
    remarkCells: dlg ? [...dlg.querySelectorAll('.pup-remark')].map((s) => (s.textContent || '').trim()) : [],
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-print-remark-20261215/round-15-noamount-back.png' })
