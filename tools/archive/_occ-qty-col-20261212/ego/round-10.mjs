const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')

await page.mouse.click(201.8, 65.8, { label: '切到正式库 YINJIA-MES' })
await page.waitForTimeout(5000)
const cur = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && /测试库|^YINJIA-MES$/.test(txt(x)))
  return el ? txt(el) : '(未找到)'
})
console.log('factory现在=' + cur)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-10-factory-switched.png' })
