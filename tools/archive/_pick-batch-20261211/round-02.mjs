// round-02:填账号/口令 → 确认登录工厂=测试库 → 登录 → 进入工作台
const task = await taskSpace(21)
const page = task.page('p1')
await page.goto('http://127.0.0.1:8091/#/login', { timeout: 60000 })
await page.waitForSelector('input[placeholder="请输入登录账号"]', { state: 'visible' })
await page.fill('css=input[placeholder="请输入登录账号"]', 'admin')
await page.fill('css=input[placeholder="请输入登录密码"]', '123456')
// 登录工厂(第二个 .el-select__wrapper 是工厂;第一个是语言)。先确认当前选的是「测试库」
const factory = await page.evaluate(() => {
  const wraps = [...document.querySelectorAll('.el-select__wrapper')]
  return wraps.map((w) => w.textContent.trim())
})
console.log({ 下拉: factory })
if (!factory[1] || !factory[1].includes('测试')) {
  await page.click('loc=css:.el-select__wrapper >> nth=1')
  await page.waitForTimeout(600)
  const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((n) => n.textContent.trim()))
  console.log({ 工厂选项: opts })
  const target = opts.find((t) => t.includes('测试')) || opts[0]
  await page.click(`css=.el-select-dropdown__item:has-text("${target}")`)
  await page.waitForTimeout(300)
}
const btn = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean))
console.log({ 按钮: btn })
await page.click('css=button:has-text("登")')
await page.waitForTimeout(3500)
console.log({ url: await page.url() })
console.log((await page.snapshot({ scope: 'full_page' })).slice(0, 2500))
