const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 40000 })
await page.evaluate(() => localStorage.removeItem('mes_token')).catch(() => {})
await page.reload({ timeout: 40000 }).catch(() => {})
await page.waitForTimeout(4000)
console.log('hash: ' + await page.evaluate(() => location.hash))
// 直接点开工厂下拉,把候选项打出来
await page.evaluate(() => { const s = document.querySelector('.login-form .el-select'); if (s) s.click() })
await page.waitForTimeout(1500)
console.log(JSON.stringify(await page.evaluate(() => ({
  items: [...document.querySelectorAll('.el-select-dropdown__item')].map((i) => (i.textContent || '').trim()),
  selects: [...document.querySelectorAll('.login-form .el-select')].length,
  formText: ((document.querySelector('.login-form') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 200),
})), null, 2))
await task.finish({ keep: [] })
