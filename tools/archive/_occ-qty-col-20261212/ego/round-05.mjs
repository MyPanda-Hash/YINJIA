const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

await page.evaluate(() => {
  const el = [...document.querySelectorAll('.tb-group')].find((g) => (g.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (el) el.querySelector('.tb-main').click()
})
await page.waitForTimeout(1500)
const menu = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const nodes = [...document.querySelectorAll('.el-dropdown-menu, .dropdown-menu, [class*="tb-menu"]')]
  return nodes.map((n) => ({ cls: String(n.className).slice(0, 60), items: [...n.querySelectorAll('li, .el-dropdown-menu__item, div')].map((i) => txt(i)).filter((t) => t && t.length < 30).slice(0, 20) }))
})
console.log(JSON.stringify(menu, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-05-menu.png' })
