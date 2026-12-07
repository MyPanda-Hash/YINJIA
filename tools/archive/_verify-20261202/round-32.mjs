const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('table.rs-t tbody tr')]
  const depts = rows.map(tr => [...tr.querySelectorAll('td')].map(td => (td.textContent||'').replace(/\s+/g,' ').trim())).filter(r => r.some(x => ['开发部','品质部','成型工艺科','计划组','企管部','组装车间','销售部','仓管部'].includes(x)))
  return { signerText: (document.querySelector('.rs-userpick')?.textContent||'').replace(/\s+/g,' ').trim(), depts }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-32-signers3.png' })
