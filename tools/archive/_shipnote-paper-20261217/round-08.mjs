const task = await useTaskSpace('shipnote-print-20261217')
const page = task.page('p1')
// 还原本次取证改过的本机纸型偏好 + 去掉被拦截打印留下的打印层
await page.evaluate(() => { localStorage.removeItem('yj.print.paper.default'); document.getElementById('yj-print-host')?.remove() })
await page.reload()
await page.waitForTimeout(1500)
const info = await page.evaluate(() => ({ pref: localStorage.getItem('yj.print.paper.default'), host: !!document.getElementById('yj-print-host') }))
console.log(JSON.stringify(info))
await task.finish({ keep: [] })
