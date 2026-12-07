const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.click('.tb-caret', { label: 'open print dropdown' })
await page.waitForTimeout(800)
const menu = await page.evaluate(() => [...document.querySelectorAll('.tb-menu .ctx-item')].map((el) => (el.textContent || '').trim()))
console.log('menu =', JSON.stringify(menu))
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.tb-menu .ctx-item')].find((el) => (el.textContent || '').trim() === '合单送货单')
  if (it) it.click()
})
await page.waitForTimeout(4500)
console.log(JSON.stringify(await page.evaluate(() => {
  const dlg = document.querySelector('.mpd-dialog')
  return {
    title: (dlg?.querySelector('.el-dialog__title')?.textContent || '').trim(),
    bar: (dlg?.querySelector('.mpd-bar')?.innerText || '').replace(/\s+/g, ' ').trim(),
    supplierInputCount: [...(dlg?.querySelectorAll('input') || [])].filter((i) => (i.placeholder || '') === '供应商').length,
    dateInputs: [...(dlg?.querySelectorAll('.el-date-editor input') || [])].map((i) => i.value),
    sum: (dlg?.querySelector('.mpd-sum')?.innerText || '').replace(/\s+/g, ' ').trim(),
    suppliers: [...new Set([...document.querySelectorAll('.mpd-dialog .el-table__body tr td:nth-child(5)')].map((td) => (td.innerText || '').trim()).filter((x) => x && x !== '-'))].slice(0, 5),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-19.png' })
