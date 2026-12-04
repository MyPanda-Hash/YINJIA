const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')
await page.evaluate(() => {
  localStorage.removeItem('mes_token')
  sessionStorage.clear()
})
await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.waitForTimeout(3500)
const info = await page.evaluate(() => ({
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder || '', val: i.value, type: i.type })),
  selects: [...document.querySelectorAll('.el-select')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 10),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/tcin-date-20261204/round-04-login.png' })
