const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.click('loc=role:button[name="全部"]')
await page.click('loc=role:button[name="查找"]')
await page.waitForFunction(
  () => [...document.querySelectorAll('td')].some((td) => (td.innerText || '').trim() === 'YJ-20261210-07'),
  undefined,
  { timeout: 20000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  hits: [...document.querySelectorAll('td')].map((td) => (td.innerText || '').trim()).filter((t) => t === 'YJ-20261210-07').length,
  summary: [...document.querySelectorAll('body *')].map((e) => (e.childElementCount === 0 ? (e.textContent || '').trim() : '')).filter((t) => t.includes('共有数据')).slice(0, 5),
  body: (document.body.innerText || '').slice(0, 500),
})), null, 2))
