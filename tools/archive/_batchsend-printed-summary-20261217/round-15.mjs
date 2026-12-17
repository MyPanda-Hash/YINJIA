const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
const docNo = 'YJ-20261012-01'
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForSelector('input[placeholder="模糊搜索"]', { timeout: 25000 })
await page.fill('input[placeholder="模糊搜索"]', docNo)
await page.click('loc=role:button[name="查找"]')
const hasRow = () => page.evaluate((no) =>
  [...document.querySelectorAll('td')].some((td) => (td.innerText || '').trim() === no), docNo)
await page.waitForFunction((no) =>
  [...document.querySelectorAll('td')].some((td) => (td.innerText || '').trim() === no), docNo, { timeout: 8000 }).catch(() => {})
if (!(await hasRow())) {
  await page.click('loc=role:button[name="全部"]')
  await page.click('loc=role:button[name="查找"]')
  await page.waitForFunction((no) =>
    [...document.querySelectorAll('td')].some((td) => (td.innerText || '').trim() === no), docNo, { timeout: 10000 }).catch(() => {})
}
const clicked = await page.evaluate((no) => {
  const el = [...document.querySelectorAll('td')].find((td) => (td.innerText || '').trim() === no)
  if (!el) return false
  el.click()
  return true
}, docNo)
console.log({ clicked })
await page.waitForFunction((no) => (document.body.innerText || '').includes('单据：' + no), docNo, { timeout: 15000 }).catch(() => {})
console.log(JSON.stringify(await page.evaluate((no) => ({
  url: location.href,
  hasDoc: (document.body.innerText || '').includes('单据：' + no),
  top: (document.body.innerText || '').slice(0, 1300),
}), docNo), null, 2))
