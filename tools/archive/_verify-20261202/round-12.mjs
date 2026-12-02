const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find(x => (x.textContent||'').trim() === '新增')
  if (b) b.click()
})
await page.waitForTimeout(1800)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find(x => (x.textContent||'').trim() === '选生产工单')
  if (b) b.click()
})
await page.waitForTimeout(1800)
console.log(JSON.stringify(await page.evaluate(() => {
  const dlg = document.querySelector('.el-dialog')
  return {
    dialogs: [...document.querySelectorAll('.el-dialog')].map(d => (d.textContent || '').replace(/\s+/g,' ').trim().slice(0, 500)),
    rows: [...document.querySelectorAll('.el-dialog .el-table__body-wrapper tbody tr')].slice(0, 5).map(tr => [...tr.querySelectorAll('td')].map(td => (td.textContent||'').replace(/\s+/g,' ').trim())),
    headers: [...document.querySelectorAll('.el-dialog .el-table__header th')].map(th => (th.textContent||'').replace(/\s+/g,' ').trim()).filter(Boolean),
    buttons: [...document.querySelectorAll('.el-dialog button')].map(b => (b.textContent||'').trim()).filter(Boolean),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-12-wo-picker.png' })
