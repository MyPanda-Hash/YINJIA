const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => ({
  defaultInputs: [...document.querySelectorAll('.sa-defaults input')].map((i) => i.value),
  rangeCells: [...document.querySelectorAll('.el-table__body tr td:nth-child(4)')].map((td) => (td.innerText || '').trim()),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-21.png' })
