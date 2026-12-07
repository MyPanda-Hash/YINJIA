const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const sel = document.querySelector('.rs-userpick')
  sel?.click()
  sel?.querySelector('.el-select__wrapper')?.click()
})
await page.waitForTimeout(900)
console.log(JSON.stringify(await page.evaluate(() => {
  const opts = [...document.querySelectorAll('.el-select-dropdown__item')].filter(e => e.offsetParent !== null)
  return opts.map(e => (e.textContent||'').replace(/\s+/g,' ').trim()).slice(0, 40)
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-29-signers.png' })
