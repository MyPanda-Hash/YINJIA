const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
const picked = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
  const tr = [...d.querySelectorAll('.el-table__row')].find((t) => (t.innerText || '').includes('MQ-TEST-GRP-20261217-02'))
  if (!tr) return 'no-row'
  const input = tr.querySelector('input[type="checkbox"]')
  if (!input) return 'no-checkbox'
  input.click()
  return 'clicked'
})
console.log({ picked })
await page.waitForFunction(
  () => {
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
    return !!d && (d.innerText || '').includes('已选 4 行')
  },
  undefined,
  { timeout: 8000 },
).catch(() => {})
const state = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
  const foot = [...d.querySelectorAll('.bsd-foot')].map((x) => x.innerText).join(' | ')
  const tr = [...d.querySelectorAll('.el-table__row')].find((t) => (t.innerText || '').includes('MQ-TEST-GRP-20261217-02'))
  return { foot, checked: !!tr?.querySelector('input[type="checkbox"]:checked'), rowClass: tr?.className || '' }
})
console.log(JSON.stringify(state, null, 2))
// 收起汇总行：已勾选的明细行应保留(合计仍是 4 行)
await page.click('loc=css:.bsd-group-toggle')
await page.waitForFunction(
  () => {
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
    return !!d && !(d.innerText || '').includes('MQ-TEST-GRP-20261217-02')
  },
  undefined,
  { timeout: 8000 },
).catch(() => {})
const collapsed = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
  return {
    foot: [...d.querySelectorAll('.bsd-foot')].map((x) => x.innerText).join(' | '),
    detailVisible: (d.innerText || '').includes('MQ-TEST-GRP-20261217-02'),
  }
})
console.log(JSON.stringify(collapsed, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/batchsend-printed-summary-20261217/collapsed-selected.png' })
