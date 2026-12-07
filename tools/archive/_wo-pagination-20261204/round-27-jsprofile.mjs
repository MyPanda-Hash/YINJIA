// 纯 JS 翻页的 CPU 采样:按脚本 / 函数聚合(表格 display:none,排除绘制)
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(8500)
await page.evaluate(() => { document.querySelector('.wol-table').style.display = 'none' })
await page.waitForTimeout(400)

await page.cdp('Profiler.enable', {})
await page.cdp('Profiler.setSamplingInterval', { interval: 100 })
await page.cdp('Profiler.start', {})
await page.evaluate(() => [...document.querySelectorAll('.el-pager li.number')].find((li) => li.textContent.trim() === '2')?.click())
await page.waitForTimeout(1600)
const { profile } = await page.cdp('Profiler.stop', {})

const byUrl = new Map()
const byFn = new Map()
for (const n of profile.nodes) {
  const f = n.callFrame
  const url = (f.url || '').split('/').pop() || '(native)'
  const hits = n.hitCount || 0
  if (!hits) continue
  const fn = (f.functionName || '(anon)') + ' @' + url + ':' + (f.lineNumber + 1)
  byUrl.set(url, (byUrl.get(url) || 0) + hits)
  byFn.set(fn, (byFn.get(fn) || 0) + hits)
}
const total = [...byUrl.values()].reduce((a, b) => a + b, 0)
console.log('JS 样本总数 ' + total + ' (≈ ' + total / 10 + 'ms)')
console.log('--- 按脚本 ---')
for (const [u, h] of [...byUrl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log((100 * h / total).toFixed(1).padStart(5) + '%  ' + h + '  ' + u)
console.log('--- 按函数(前 20)---')
for (const [f, h] of [...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log((100 * h / total).toFixed(1).padStart(5) + '%  ' + h + '  ' + f)
await task.finish({ keep: [] })
