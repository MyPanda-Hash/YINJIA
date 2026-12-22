const task = await useTaskSpace('batch-ledger-deploy-20261218')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER?docNo=YJ-20261105-05', { timeout: 30000 })
await page.waitForTimeout(4000)
const pre = await page.evaluate(() => ({
  hash: location.hash,
  summary: document.querySelector('.batch-sum-line')?.innerText?.replace(/\s+/g, ' ').trim() || '',
  body: (document.body.innerText || '').slice(0, 300),
}))
console.log('pre', JSON.stringify(pre))
const clicked = await page.evaluate(() => {
  const b = document.querySelector('.batch-sum-line')
  if (!b) return false
  b.click()
  return true
})
console.log('clicked', clicked)
await page.waitForTimeout(1500)
const dlg = await page.evaluate(() => {
  const d = document.querySelector('.el-dialog')
  if (!d) return { found: false }
  const tables = [...d.querySelectorAll('table')]
  return {
    found: true,
    title: d.querySelector('.el-dialog__title')?.innerText?.trim() || '',
    text: (d.innerText || '').replace(/\s+/g, ' ').slice(0, 1500),
    tableCount: tables.length,
    rows: [...d.querySelectorAll('.el-table__body-wrapper tbody tr')].slice(0, 20).map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()),
  }
})
console.log(JSON.stringify(dlg, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/batch-ledger-deploy-20261218/round-03.png' })
