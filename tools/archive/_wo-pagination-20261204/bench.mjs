const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://localhost:5173/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 60000 })
await page.waitForTimeout(6000)
const r = await page.evaluate(() => {
  const N = 2800
  const t0 = performance.now()
  const wrap = document.createElement('div')
  wrap.style.cssText = 'position:absolute;left:-99999px;top:0;width:4000px'
  for (let i = 0; i < N; i++) {
    const d = document.createElement('div')
    d.className = 'bench-cell'
    d.style.cssText = 'display:inline-block;width:120px;height:28px;border:1px solid #eee;font-size:12px'
    d.textContent = 'GD-2026-11-0001'
    wrap.appendChild(d)
  }
  const t1 = performance.now()
  document.body.appendChild(wrap)
  const t2 = performance.now()
  void wrap.offsetHeight
  const t3 = performance.now()
  wrap.remove()
  return { createDom: Math.round(t1 - t0), append: Math.round(t2 - t1), layout: Math.round(t3 - t2) }
})
console.log('纯 DOM 造 2800 个单元格: ' + JSON.stringify(r))
await task.finish({ keep: [] })
