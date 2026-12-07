const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(3000)
const clicked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body-wrapper tbody tr')]
  const tr = rows.find(r => (r.textContent||'').includes('BHC-2026-12-0002'))
  if (tr) { tr.click(); return true }
  return false
})
await page.waitForTimeout(2000)
console.log(JSON.stringify(await page.evaluate(() => {
  const sign = [...document.querySelectorAll('.q-signrow .q-signitem')].map(p => ({ label: (p.querySelector('.q-signitem-label')?.textContent||'').trim(), value: (p.querySelector('input')?.value ?? ''), readonly: !!p.querySelector('input')?.readOnly }))
  const header = [...document.querySelectorAll('.q-pairs .q-pair')].map(p => ({ label: (p.querySelector('.q-label')?.textContent||'').trim(), value: (p.querySelector('input')?.value ?? '') })).filter(x => ['责任人','客户名称','产品编码'].includes(x.label))
  return { clicked, docno: document.querySelector('.rs-docno-input')?.value || '', sign, header, body: (document.body.textContent||'').replace(/\s+/g,' ').trim().slice(0,240) }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-35-bhc2-open.png' })
