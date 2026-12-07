// 定位:翻页 600ms 里,有多少是 JS(Vue patch)、多少是绘制/布局
const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()

const flip = async (label, prep) => {
  await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
  await page.waitForTimeout(8500)
  if (prep) await page.evaluate(prep)
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    window.__lt = []
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)) }).observe({ entryTypes: ['longtask'] })
  })
  const t0 = Date.now()
  await page.evaluate(() => [...document.querySelectorAll('.el-pager li.number')].find((li) => li.textContent.trim() === '2')?.click())
  await page.waitForTimeout(2500)
  const lt = await page.evaluate(() => window.__lt)
  console.log(label + ': 长任务 ' + JSON.stringify(lt) + ' 合计 ' + lt.reduce((a, b) => a + b, 0) + 'ms,墙钟 ~' + (Date.now() - t0) + 'ms')
}

await flip('A 正常翻页', null)
await flip('B 表格 visibility:hidden(跳过绘制,保留布局)', () => { document.querySelector('.wol-table').style.visibility = 'hidden' })
await flip('C 表格 display:none(连布局也跳过 = 纯 JS)', () => { document.querySelector('.wol-table').style.display = 'none' })
await task.finish({ keep: [] })
