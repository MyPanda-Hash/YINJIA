// round-02.mjs —— 诊断:5173 打开后到底是什么状态
const task = await taskSpace('wh-role-align-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 30000 })
await page.waitForTimeout(5000)
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  token: localStorage.getItem('mes_token') ? '(has token)' : '(none)',
  factory: localStorage.getItem('mes_factory'),
  inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder || i.name || i.type),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 12),
  bodyStart: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/YINJIA-main/tools/archive/_wh-role-align-20261202/_diag-5173.png' })
