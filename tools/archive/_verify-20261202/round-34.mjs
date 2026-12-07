const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_BHC?docNo=BHC-2026-12-0002', { timeout: 30000 })
await page.waitForTimeout(3500)
const before = await page.evaluate(() => {
  const sign = [...document.querySelectorAll('.q-signrow .q-signitem')].map(p => ({ label: (p.querySelector('.q-signitem-label')?.textContent||'').trim(), value: (p.querySelector('input')?.value ?? ''), readonly: !!p.querySelector('input')?.readOnly }))
  const header = [...document.querySelectorAll('.q-pairs .q-pair')].map(p => ({ label: (p.querySelector('.q-label')?.textContent||'').trim(), value: (p.querySelector('input')?.value ?? '') })).filter(x => x.label === '责任人' || x.label === '客户名称')
  return { sign, header }
})
console.log(JSON.stringify(before, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-34-bhc2.png' })
