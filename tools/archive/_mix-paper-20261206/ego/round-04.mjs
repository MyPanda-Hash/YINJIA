// round-04.mjs — 退出登录 → 登录页:选「YINJIA-MES·测试库」工厂后登录
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')

// 打开用户菜单 → 退出
await page.evaluate(() => {
  const el = document.querySelector('.t-user-info')
  if (el) el.click()
})
await page.waitForTimeout(800)
const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const target = [...document.querySelectorAll('.el-dropdown-menu__item, .el-menu--popup li, li')]
    .find((el) => txt(el) === '退出')
  if (target) { target.click(); return true }
  return false
})
await page.waitForTimeout(3000)
console.log('clicked 退出: ' + out)

const loginPage = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    hash: location.hash,
    inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder || '', cls: i.className || '', val: i.value || '' })),
    selects: [...document.querySelectorAll('.el-select')].map((s) => txt(s)),
    buttons: [...document.querySelectorAll('button')].map(txt).filter(Boolean).slice(0, 10),
    body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
  }
})
console.log(JSON.stringify(loginPage, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r04-login.png' })
