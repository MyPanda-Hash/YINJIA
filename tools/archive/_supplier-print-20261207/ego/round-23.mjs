const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.evaluate(() => {
  const row = document.querySelectorAll('.el-table__body tr')[0]
  const btn = [...row.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '编辑')
  if (btn) btn.click()
})
await page.waitForTimeout(1300)
console.log(JSON.stringify(await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  return {
    title: (dlg?.querySelector('.el-dialog__title')?.textContent || '').trim(),
    formLabels: [...(dlg?.querySelectorAll('.el-form-item__label') || [])].map((x) => (x.innerText || '').trim()),
    dateInputs: [...(dlg?.querySelectorAll('.sa-date-range input') || [])].map((i) => i.value),
    datePlaceholders: [...(dlg?.querySelectorAll('.sa-date-range input') || [])].map((i) => i.placeholder),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-23.png' })
