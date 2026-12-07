const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.click('.qr-foot-table .el-select >> nth=1')
await page.waitForTimeout(500)
const visible = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')]
  .filter((e) => e.offsetParent !== null)
  .map((e) => (e.textContent || '').trim()))
console.log(JSON.stringify({ visible }))
if (visible.includes('让步使用')) {
  const r = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const it = items.find((e) => (e.textContent || '').trim() === '让步使用')
    if (it) it.click()
    return !!it
  })
  console.log('clicked=' + r)
} else {
  await page.keyboard.type('让步使用')
  await page.waitForTimeout(400)
  await page.keyboard.press('Enter')
  console.log('typed+enter')
}
await page.waitForTimeout(400)
const sels = await page.evaluate(() => [...document.querySelectorAll('.qc-rec-sheet .el-select')].map((s) => (s.innerText || '').replace(/\s+/g, ' ').trim()))
console.log(JSON.stringify(sels))
