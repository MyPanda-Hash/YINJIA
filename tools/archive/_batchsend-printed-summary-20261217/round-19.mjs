const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
const docNo = 'YJ-20261012-07'
await page.fill('input[placeholder="模糊搜索"]', docNo)
await page.click('loc=role:button[name="查找"]')
await page.waitForFunction((no) =>
  [...document.querySelectorAll('td')].some((td) => (td.innerText || '').trim() === no), docNo, { timeout: 10000 }).catch(() => {})
await page.evaluate((no) => {
  const el = [...document.querySelectorAll('td')].find((td) => (td.innerText || '').trim() === no)
  if (el) el.click()
}, docNo)
await page.waitForFunction((no) => (document.body.innerText || '').includes('单据：' + no), docNo, { timeout: 15000 }).catch(() => {})
const head = await page.evaluate((no) => ({
  hasDoc: (document.body.innerText || '').includes('单据：' + no),
  status: (document.querySelector('.doc-status')?.innerText || '').trim(),
}), docNo)
console.log({ head })
await page.click('text="生单"')
await page.waitForFunction(
  () => [...document.querySelectorAll('.el-dialog')].some((d) => (d.innerText || '').includes('分批送料')),
  undefined,
  { timeout: 20000 },
).catch(() => {})
const dialog = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.innerText || '').includes('分批送料'))
  if (!d) return null
  return {
    title: d.querySelector('.el-dialog__title')?.innerText || '',
    tables: d.querySelectorAll('.el-table').length,
    text: (d.innerText || '').slice(0, 2500),
  }
})
console.log(JSON.stringify(dialog, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/batchsend-printed-summary-20261217/collapsed.png' })
