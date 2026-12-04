// CPU 采样:翻页那一下到底耗在哪些函数
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(9000)

await page.cdp('Profiler.enable', {})
await page.cdp('Profiler.setSamplingInterval', { interval: 200 })
await page.cdp('Profiler.start', {})
await page.evaluate(() => [...document.querySelectorAll('.el-pager li.number')].find((li) => li.textContent.trim() === '2')?.click())
await page.waitForTimeout(3500)
const { profile } = await page.cdp('Profiler.stop', {})

const byId = new Map(profile.nodes.map((n) => [n.id, n]))
const totals = new Map()
for (const n of profile.nodes) {
  const f = n.callFrame
  const name = (f.functionName || '(anon)') + ' @ ' + (f.url || '').split('/').pop() + ':' + (f.lineNumber + 1)
  totals.set(name, (totals.get(name) || 0) + (n.hitCount || 0))
}
const total = [...totals.values()].reduce((a, b) => a + b, 0)
const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)
console.log('样本总数 ' + total)
for (const [name, hits] of top) console.log((100 * hits / total).toFixed(1).padStart(5) + '%  ' + hits.toString().padStart(6) + '  ' + name)
await task.finish({ keep: [] })
