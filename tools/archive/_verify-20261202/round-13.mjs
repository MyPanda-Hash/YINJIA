const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const dlg = document.querySelector('.el-dialog')
  const rows = [...(dlg?.querySelectorAll('.el-table__body-wrapper tbody tr') || [])].map(tr => [...tr.querySelectorAll('td')].map(td => (td.textContent||'').replace(/\s+/g,' ').trim()))
  return rows.map(r => ({ wo: r[0], line: r[1], code: r[2], customer: r[11], can: r[10], built: r[12] }))
}), null, 2))
