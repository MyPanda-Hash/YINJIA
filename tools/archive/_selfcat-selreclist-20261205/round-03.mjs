// round-03: 只抓 body 文本/结构（ego 没有 page.on）
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(6000)
const st = await page.evaluate(() => {
  const body = document.body.innerText || ''
  return {
    hash: location.hash,
    len: body.length,
    head: body.slice(0, 600),
    tail: body.slice(-600),
    panels: document.querySelectorAll('.panelx-list').length,
    approval: !!document.querySelector('.approval-layout'),
    toasts: [...document.querySelectorAll('.el-message')].map((x) => (x.textContent || '').trim()),
    inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder || i.type).slice(0, 10),
  }
})
out(st)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-03.png', fullPage: false })
task.finish({ keep: [] })
