const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.click('loc=role:button[name="Switch language"]')
await page.waitForTimeout(600)
const ok = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-dropdown-menu__item, .el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
  const it = items.find((e) => (e.textContent || '').includes('简体中文'))
  if (it) it.click()
  return !!it
})
await page.waitForTimeout(2500)
console.log(JSON.stringify({ ok, body: (await page.evaluate(() => (document.body.innerText || '').slice(-450))) }, null, 2))
