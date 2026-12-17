const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.click('loc=css:.bsd-group-toggle')
await page.waitForFunction(
  () => {
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
    return !!d && (d.innerText || '').includes('MQ-TEST-GRP-20261217-02')
  },
  undefined,
  { timeout: 8000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
  const tr = [...d.querySelectorAll('.el-table__row')].find((t) => (t.innerText || '').includes('MQ-TEST-GRP-20261217-02'))
  return {
    checkedAfterReopen: !!tr?.querySelector('input[type="checkbox"]:checked'),
    foot: [...d.querySelectorAll('.bsd-foot')].map((x) => x.innerText).join(' | '),
    summaryQty: tr ? tr.innerText.replace(/\s+/g, ' ').trim() : '',
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/batchsend-printed-summary-20261217/final-expanded.png' })
