const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const sel = document.querySelectorAll('.el-select')[0]
  const inp = sel?.querySelector('input')
  if (inp) { inp.focus(); inp.click() }
  sel?.click()
})
await page.waitForTimeout(900)
const picked = await page.evaluate(() => {
  const opts = [...document.querySelectorAll('.el-select-dropdown__item')]
  const vis = opts.filter(e => e.offsetParent !== null)
  const target = vis.find(e => (e.textContent||'').trim() === '不合格') || opts.find(e => (e.textContent||'').trim() === '不合格')
  if (target) { target.click(); return true }
  return false
})
await page.waitForTimeout(700)
console.log(JSON.stringify({ picked, values: await page.evaluate(() => [...document.querySelectorAll('.el-select')].map(s => (s.textContent||'').replace(/\s+/g,' ').trim())) }, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-18-conclusion-picked.png' })
