const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const sign = [...document.querySelectorAll('.q-signrow .q-signitem')].map(p => ({ label: (p.querySelector('.q-signitem-label')?.textContent||'').trim(), value: (p.querySelector('input')?.value ?? ''), readonly: !!p.querySelector('input')?.readOnly }))
  const header = [...document.querySelectorAll('.q-pairs .q-pair')].map(p => ({ label: (p.querySelector('.q-label')?.textContent||'').trim(), value: (p.querySelector('input')?.value ?? '') })).filter(x => ['责任人','客户名称','产品编码'].includes(x.label))
  return { sign, header, body: (document.body.textContent||'').replace(/\s+/g,' ').trim().slice(0,260) }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-36-bhc2-open2.png' })
