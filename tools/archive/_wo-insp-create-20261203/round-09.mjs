const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')
const clicked = await page.evaluate(() => {
  const row = [...document.querySelectorAll('.wpb-grid-row')].find((e) => (e.textContent || '').includes('GD-2026-12-0002'))
  if (!row) return 'no-row'
  const link = row.querySelector('.wpb-no')
  if (!link) return 'no-link'
  link.click()
  return 'clicked'
})
console.log(clicked)
await page.waitForTimeout(5000)
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1200),
})), null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r09-list.png', fullPage: true })
