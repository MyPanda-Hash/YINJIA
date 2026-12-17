const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.waitForFunction(
  () => {
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
    return !!d && (d.innerText || '').includes('已打印待生单')
  },
  undefined,
  { timeout: 15000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
  if (!d) return null
  const groups = [...d.querySelectorAll('.bsd-group-toggle')].map((el) => (el.innerText || '').trim())
  return {
    tables: d.querySelectorAll('.el-table').length,
    rows: [...d.querySelectorAll('.el-table__row')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 20),
    groupToggles: groups,
    groupCount: groups.length,
    text: (d.innerText || '').slice(0, 1800),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/batchsend-printed-summary-20261217/collapsed.png' })
