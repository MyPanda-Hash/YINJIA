const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.keyboard.press('Escape')
await page.fill('input[placeholder="模糊搜索"]', 'YJ-20261210-07')
await page.click('loc=role:button[name="查找"]')
await page.waitForFunction(
  () => [...document.querySelectorAll('.el-table__cell')].some((c) => (c.innerText || '').includes('YJ-20261210-07')),
  undefined,
  { timeout: 20000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  hits: [...document.querySelectorAll('.el-table__cell')].map((c) => (c.innerText || '').trim()).filter((t) => t.includes('YJ-20261210-07')),
  body: (document.body.innerText || '').slice(0, 900),
})), null, 2))
await page.click('text="YJ-20261210-07"')
await page.waitForFunction(
  () => document.body.innerText.includes('单据：YJ-20261210-07') || document.body.innerText.includes('单据: YJ-20261210-07'),
  undefined,
  { timeout: 15000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  header: [...document.querySelectorAll('body *')].map((e) => (e.childElementCount === 0 ? (e.textContent || '').trim() : '')).filter((t) => t && t.includes('YJ-20261210-07')).slice(0, 10),
  hasDoc: (document.body.innerText || '').includes('单据：YJ-20261210-07'),
})), null, 2))
