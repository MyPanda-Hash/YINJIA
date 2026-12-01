// 2026-12-01 全链路复跑 —— 第 1 轮:看清登录页「登录工厂」选择器
const task = await taskSpace('qc-e2e-20261201')
const page = task.page('p1')
await page.evaluate(() => { localStorage.clear() }).catch(() => {})
await page.goto('http://36.140.66.163:8090/#/login', { timeout: 60000 })
await page.waitForTimeout(3500)
const info = await page.evaluate(() => ({
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type, val: i.value })),
  selects: [...document.querySelectorAll('.el-select, .el-select__wrapper')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 10),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
}))
console.log(JSON.stringify(info, null, 2))
