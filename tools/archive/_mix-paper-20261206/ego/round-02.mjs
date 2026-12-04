// round-02.mjs — 找退出登录/切换账套的入口(点右上角用户菜单,把弹出项全列出来)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(500)

const menu = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const el = document.querySelector('.t-user-info') || document.querySelector('[class*="user el-tooltip"]')
  if (el) el.click()
  return { clicked: el ? el.className : '' }
})
await page.waitForTimeout(1200)
const items = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    dropdowns: [...document.querySelectorAll('.el-dropdown-menu__item, .el-menu--popup li, .popover-item')].map(txt).filter(Boolean),
    bodyTail: (document.body.innerText || '').replace(/\s+/g, ' ').slice(-500),
  }
})
console.log(JSON.stringify({ menu, items }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r02-usermenu.png' })
