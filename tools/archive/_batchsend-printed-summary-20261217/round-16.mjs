const task = await useTaskSpace('batchsend-printed-summary-20261217')
const page = task.page('p1')
await page.click('text="生单"')
await page.waitForFunction(
  () => [...document.querySelectorAll('.el-popper')].some((p) => p.offsetParent !== null && /暂收|送料|生单/.test(p.innerText || '')),
  undefined,
  { timeout: 10000 },
).catch(() => {})
console.log(JSON.stringify(await page.evaluate(() => ({
  visiblePoppers: [...document.querySelectorAll('.el-popper')].filter((p) => p.offsetParent !== null).map((p) => (p.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 800)),
})), null, 2))
console.log(await page.snapshot())
