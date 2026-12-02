const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/login', { timeout: 60000 })
await page.waitForTimeout(5000)
try { await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/probe-login.png' }); console.log('login shot ok') }
catch (e) { console.log('login shot failed: ' + e.message.split('\n')[0]) }
await task.finish({ keep: [] })
