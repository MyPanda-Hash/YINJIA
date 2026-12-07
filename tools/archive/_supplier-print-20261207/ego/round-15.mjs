const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.click('.mpd-dialog .el-dialog__footer .el-button--primary', { label: 'confirm selection' })
await page.waitForTimeout(5000)
console.log(JSON.stringify(await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const mdn = document.querySelector('.mdn')
  return {
    visibleTitles: dialogs.map((d) => (d.querySelector('.el-dialog__title')?.textContent || '').trim()),
    bar: (mdn?.querySelector('.mdn-bar')?.innerText || '').replace(/\s+/g, ' ').trim(),
    tip: (mdn?.querySelector('.mdn-tip')?.innerText || '').replace(/\s+/g, ' ').trim(),
    rowCount: mdn?.querySelectorAll('.el-table__body tr').length,
    headers: [...(mdn?.querySelectorAll('.el-table__header th') || [])].map((th) => (th.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
    foot: (mdn?.querySelector('.mdn-foot')?.innerText || '').replace(/\s+/g, ' ').trim(),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-15.png' })
