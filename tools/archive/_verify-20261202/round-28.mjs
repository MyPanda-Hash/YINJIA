const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const bars = [...document.querySelectorAll('.rs-sectionbar')].map(e => (e.textContent||'').replace(/\s+/g,' ').trim())
  const stock = [...document.querySelectorAll('.rs-stock-type')].map(e => (e.textContent||'').replace(/\s+/g,' ').trim())
  const depts = [...document.querySelectorAll('table.rs-t tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => (td.textContent||'').replace(/\s+/g,' ').trim())).filter(r => r.some(x => ['开发部','品质部','成型工艺科','计划组','企管部'].includes(x)))
  const userpicks = [...document.querySelectorAll('.rs-userpick')].map(e => ({ text: (e.textContent||'').replace(/\s+/g,' ').trim(), html: e.outerHTML.slice(0,200) }))
  return { bars, stock, depts, userpicks, hasRelated: (document.body.textContent||'').includes('相关变更') }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-28-rd-sheet.png' })
