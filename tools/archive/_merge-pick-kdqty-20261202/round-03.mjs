// round-03:看登录页的可交互元素(snapshot),找登录工厂下拉与账号密码框
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
console.log('hash: ' + (await page.evaluate(() => location.hash)))
const snap = await page.snapshot()
const text = typeof snap === 'string' ? snap : JSON.stringify(snap, null, 2)
console.log(text.slice(0, 6000))
