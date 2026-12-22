const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
const info = await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  title: document.title,
  chips: [...document.querySelectorAll('.tools .doc-chip, .tools .doc-status')].map((x) => (x.textContent || '').trim()),
  selectedRow: [...document.querySelectorAll('.el-table__body-wrapper tbody tr.cur-row, .el-table__body-wrapper tbody tr.current-row')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 3),
}))
console.log(JSON.stringify(info, null, 2))
