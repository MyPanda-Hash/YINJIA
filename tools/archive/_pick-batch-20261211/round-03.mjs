// round-03:点「进入系统」→ 进入工作台,打开「手机扫码 → 生成工单领料/退料单」
const task = await taskSpace(21)
const page = task.page('p1')
if (!(await page.url()).includes('login')) {
  await page.goto('http://127.0.0.1:8091/#/login', { timeout: 60000 })
  await page.waitForSelector('input[placeholder="请输入登录账号"]', { state: 'visible' })
  await page.fill('css=input[placeholder="请输入登录账号"]', 'admin')
  await page.fill('css=input[placeholder="请输入登录密码"]', '123456')
  await page.click('css=button:has-text("进入系统")')
  await page.waitForTimeout(3500)
}
console.log({ url: await page.url() })
// 直接走前端路由到开单工作台(菜单层级变动不影响这条验收)
await page.goto('http://127.0.0.1:8091/#/panelx/list/MOBILE_PICK_CREATE', { timeout: 60000 })
await page.waitForTimeout(2500)
console.log({ url: await page.url() })
console.log((await page.snapshot({ scope: 'full_page' })).slice(0, 4000))
