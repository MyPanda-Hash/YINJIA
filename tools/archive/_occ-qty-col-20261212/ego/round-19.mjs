const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const rows = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return [...document.querySelectorAll('.doc-select-rail tbody tr')]
    .map((r) => txt(r)).filter(Boolean).map((t) => (t.match(/^[A-Z]{2}-\d{8}-\d+/) || [''])[0]).filter(Boolean)
})
console.log(JSON.stringify(rows))
await import('node:fs/promises').then(async (fs) => {
  await fs.writeFile('C:/Users/Lenovo/ego/yj-occ-col-20261212/rail-orders.json', JSON.stringify(rows))
})
