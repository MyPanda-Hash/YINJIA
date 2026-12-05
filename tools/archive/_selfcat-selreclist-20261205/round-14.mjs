// round-14: 看 localStorage 键（准备切工厂/测试库）
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(2500)
const keys = await page.evaluate(() => Object.keys(localStorage).map((k) => ({ k, v: String(localStorage.getItem(k) || '').slice(0, 60) })))
console.log(JSON.stringify(keys, null, 2))
task.finish({ keep: [] })
