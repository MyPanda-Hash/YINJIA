const task = await taskSpace('verify-20261202')
const page = task.page('p1')
// 找到「检验结论」所在行的 el-select,点开
await page.evaluate(() => {
  const tds = [...document.querySelectorAll('td, .qr-cell')]
  const labelCell = tds.find(td => (td.textContent || '').trim() === '检验结论')
  const row = labelCell?.closest('tr') || labelCell?.parentElement
  const sel = row?.querySelector('.el-select')
  if (sel) {
    const inp = sel.querySelector('input')
    if (inp) inp.click()
    sel.click()
  }
})
await page.waitForTimeout(800)
console.log(JSON.stringify(await page.evaluate(() => ({
  options: [...document.querySelectorAll('.el-select-dropdown__item')].map(e => (e.textContent||'').trim()).filter(Boolean),
  visibleDropdowns: [...document.querySelectorAll('.el-select-dropdown')].filter(e => e.offsetParent !== null).length,
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-16-conclusion.png' })
