// round-04: 登录页 DOM 结构（工厂下拉/输入框/按钮）
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/login', { timeout: 60000 })
await page.waitForTimeout(3000)
const st = await page.evaluate(() => ({
  selects: [...document.querySelectorAll('.el-select')].map((s) => (s.innerText || '').replace(/\s+/g, ' ').trim()),
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type, cls: i.className })),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()),
  labels: [...document.querySelectorAll('.el-form-item__label, label')].map((l) => (l.innerText || '').trim()).slice(0, 12),
}))
out(st)
task.finish({ keep: [] })
