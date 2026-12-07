// round-21: 诊断当前会话状态（5173）
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/login', { timeout: 60000 })
await page.waitForTimeout(3000)
const st = await page.evaluate(() => ({
  hash: location.hash,
  keys: Object.keys(localStorage),
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type })).slice(0, 10),
  bodyHead: (document.body.innerText || '').slice(0, 160),
  cookies: document.cookie,
}))
out(st)
task.finish({ keep: [] })
