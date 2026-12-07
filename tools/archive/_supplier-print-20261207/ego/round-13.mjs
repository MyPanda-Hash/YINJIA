const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.tb-menu .ctx-item')].find((el) => (el.textContent || '').trim() === '合单送货单')
  if (it) it.click()
})
await page.waitForTimeout(4500)
console.log(JSON.stringify(await page.evaluate(() => {
  const dlg = document.querySelector('.mpd-dialog')
  return {
    dialogTitle: (dlg?.querySelector('.el-dialog__title')?.textContent || '').trim(),
    barText: (dlg?.querySelector('.mpd-bar')?.innerText || '').replace(/\s+/g, ' ').trim(),
    dateInputs: [...(dlg?.querySelectorAll('input') || [])].map((i) => i.value).filter(Boolean),
    checked: [...(dlg?.querySelectorAll('input[type="checkbox"]') || [])].map((i) => i.checked),
    hint: (dlg?.querySelector('.mpd-hint')?.innerText || '').replace(/\s+/g, ' ').trim(),
    sum: (dlg?.querySelector('.mpd-sum')?.innerText || '').replace(/\s+/g, ' ').trim(),
    footer: (dlg?.querySelector('.mpd-picked')?.innerText || '').replace(/\s+/g, ' ').trim(),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-13.png' })
