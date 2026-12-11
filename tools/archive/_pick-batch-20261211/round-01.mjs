// round-01:打开 8091(新代码实例)→ 登录(测试账套 YJ_TEST)→ 看一眼落地页
const task = await taskSpace('扫码领料 用料表/分批生单 验证')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8091/', { timeout: 60000 })
await page.waitForTimeout(1500)
console.log({ url: await page.url(), title: await page.title() })
console.log(await page.snapshot())
