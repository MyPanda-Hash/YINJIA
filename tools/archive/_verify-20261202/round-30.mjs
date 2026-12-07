const task = await taskSpace('verify-20261202')
const page = task.page('p1')
const picked = await page.evaluate(() => {
  const opts = [...document.querySelectorAll('.el-select-dropdown__item')].filter(e => e.offsetParent !== null)
  const a = opts.find(e => (e.textContent||'').trim() === '车美晶')
  if (a) a.click()
  return true
})
await page.waitForTimeout(500)
const picked2 = await page.evaluate(() => {
  const opts = [...document.querySelectorAll('.el-select-dropdown__item')].filter(e => e.offsetParent !== null)
  const a = opts.find(e => (e.textContent||'').trim() === '冯敏')
  if (a) a.click()
  return true
})
await page.waitForTimeout(700)
await page.evaluate(() => document.body.click())
await page.waitForTimeout(1500)
console.log(JSON.stringify(await page.evaluate(() => {
  const depts = [...document.querySelectorAll('table.rs-t tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => (td.textContent||'').replace(/\s+/g,' ').trim())).filter(r => r.some(x => ['开发部','品质部','成型工艺科','计划组','企管部','组装车间','销售部','仓管部'].includes(x)))
  return {
    picked: [true, true],
    signerText: (document.querySelector('.rs-userpick')?.textContent||'').replace(/\s+/g,' ').trim(),
    depts,
    body: (document.body.textContent||'').replace(/\s+/g,' ').trim().slice(-260),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-30-signers-picked.png' })
