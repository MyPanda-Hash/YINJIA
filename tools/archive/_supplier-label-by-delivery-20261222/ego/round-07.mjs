const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body-wrapper tbody tr')]
  return { count: rows.length, rows: rows.slice(0, 30).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()) }
})
console.log(JSON.stringify(info, null, 2))
