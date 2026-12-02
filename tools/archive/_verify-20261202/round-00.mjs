const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/', { timeout: 30000 })
await page.waitForTimeout(2500)
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  inputs: [...document.querySelectorAll('input')].map(i => ({ ph: i.placeholder, type: i.type, val: i.value })),
  buttons: [...document.querySelectorAll('button')].map(b => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 12),
  selects: [...document.querySelectorAll('.el-select')].map(s => (s.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 6),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-00-login.png' })
