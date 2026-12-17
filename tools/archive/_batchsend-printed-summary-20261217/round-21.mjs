const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.click('loc=css:.bsd-group-toggle')
await page.waitForFunction(
  () => {
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
    return !!d && (d.innerText || '').includes('20261217-95') && (d.innerText || '').includes('20261217-96')
  },
  undefined,
  { timeout: 10000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
  return {
    caretOpen: !!d.querySelector('.bsd-group-caret.is-open'),
    rows: [...d.querySelectorAll('.el-table__row')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 24),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/batchsend-printed-summary-20261217/expanded.png' })
