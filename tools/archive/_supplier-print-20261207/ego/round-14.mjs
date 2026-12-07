const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const rows = await page.evaluate(() => [...document.querySelectorAll('.mpd-dialog .el-table__body tr')].length)
console.log('rows =', rows)
await page.click('.mpd-dialog .el-table__body tr:nth-child(1) .el-checkbox__inner', { label: 'pick doc 1' })
await page.waitForTimeout(500)
await page.click('.mpd-dialog .el-table__body tr:nth-child(3) .el-checkbox__inner', { label: 'pick doc 2' })
await page.waitForTimeout(500)
console.log(JSON.stringify(await page.evaluate(() => ({
  footer: (document.querySelector('.mpd-dialog .mpd-picked')?.innerText || '').replace(/\s+/g, ' ').trim(),
  checkedNo: [...document.querySelectorAll('.mpd-dialog .el-table__body tr')].filter((r) => r.querySelector('.el-checkbox.is-checked')).length,
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-14.png' })
