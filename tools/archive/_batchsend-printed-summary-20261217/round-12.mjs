const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForSelector('input[placeholder="模糊搜索"]', { timeout: 25000 })
await page.fill('input[placeholder="模糊搜索"]', 'YJ-20261210-07')
await page.click('loc=role:button[name="查找"]')
await page.waitForFunction(
  () => [...document.querySelectorAll('td')].some((td) => (td.innerText || '').trim() === 'YJ-20261210-07'),
  undefined,
  { timeout: 20000 },
).catch(() => {})
const clicked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('td')].find((td) => (td.innerText || '').trim() === 'YJ-20261210-07')
  if (!el) return false
  el.click()
  return true
})
console.log({ clicked })
await page.waitForFunction(
  () => (document.body.innerText || '').includes('单据：YJ-20261210-07'),
  undefined,
  { timeout: 15000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  hasDoc: (document.body.innerText || '').includes('单据：YJ-20261210-07'),
  body: (document.body.innerText || '').slice(0, 700),
})), null, 2))
