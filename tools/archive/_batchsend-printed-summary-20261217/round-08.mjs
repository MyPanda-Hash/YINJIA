const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  dropdowns: [...document.querySelectorAll('.el-dropdown-menu, .el-select-dropdown, .el-dialog')].map((d) => (d.innerText || '').slice(0, 700)),
  popperVisible: [...document.querySelectorAll('.el-popper')].filter((d) => d.offsetParent !== null).map((d) => (d.innerText || '').slice(0, 500)),
})), null, 2))
console.log(await page.snapshot())
