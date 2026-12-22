const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
await page.reload()
await page.waitForTimeout(3000)
const info = await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  scripts: [...document.scripts].map((s) => s.src).filter(Boolean),
  perf: performance.getEntriesByType('resource').map((x) => x.name).filter((n) => /PanelxList|index-/.test(n)).slice(-6),
}))
console.log(JSON.stringify(info, null, 2))
