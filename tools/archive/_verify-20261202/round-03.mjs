const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_PROC_INSP_DETAIL', { timeout: 30000 })
await page.waitForTimeout(3500)
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  title: (document.querySelector('.page-title, .panel-title, h1, h2')?.textContent || '').trim(),
  headers: [...document.querySelectorAll('.el-table__header th, table thead th')].map(th => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
  rowCount: document.querySelectorAll('.el-table__body-wrapper tbody tr').length,
  firstRows: [...document.querySelectorAll('.el-table__body-wrapper tbody tr')].slice(0, 4).map(tr => [...tr.querySelectorAll('td')].map(td => (td.textContent || '').replace(/\s+/g, ' ').trim())),
  bodyText: (document.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-03-proc-detail.png' })
