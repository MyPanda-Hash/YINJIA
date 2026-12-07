const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((el) => (el.textContent || '').includes('打印'))
  if (g) g.click()
})
await page.waitForTimeout(1500)
console.log(JSON.stringify(await page.evaluate(() => ({
  menus: [...document.querySelectorAll('.el-dropdown-menu, .el-dropdown-menu__item')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
  groups: [...document.querySelectorAll('.tb-group')].map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-07.png' })
