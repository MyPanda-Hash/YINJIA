// round-02: 页面为什么没渲染 —— 抓 body 文本 / 控制台错误 / 接口 500
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(String(m.text()).slice(0, 500)) })
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 500)))

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(5000)
const st = await page.evaluate(() => {
  const body = document.body.innerText || ''
  return {
    hash: location.hash,
    title: document.title,
    len: body.length,
    head: body.slice(0, 500),
    tail: body.slice(-800),
    panels: [...document.querySelectorAll('.panelx-list')].length,
    approval: !!document.querySelector('.approval-layout'),
    loginInputs: [...document.querySelectorAll('input')].map((i) => i.placeholder || i.type).slice(0, 8),
  }
})
out(st)
out({ errors })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-02.png', fullPage: false })
task.finish({ keep: [] })
