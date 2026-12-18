const task = await useTaskSpace('batch-ledger-deploy-20261218')
const page = task.page('p1')
const clicks = await page.evaluate(() => {
  const icons = [...document.querySelectorAll('.el-dialog .el-table__expand-icon')]
  icons.forEach((el) => el.click())
  return icons.length
})
await page.waitForTimeout(800)
const detail = await page.evaluate(() => ({
  expanded: document.querySelectorAll('.el-dialog .batch-group-detail').length,
  rows: [...document.querySelectorAll('.el-dialog .batch-group-detail tbody tr')].map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()),
  dialogText: (document.querySelector('.el-dialog')?.innerText || '').replace(/\s+/g, ' ').slice(0, 2000),
}))
console.log(JSON.stringify({ clicks, detail }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/batch-ledger-deploy-20261218/round-04.png' })
