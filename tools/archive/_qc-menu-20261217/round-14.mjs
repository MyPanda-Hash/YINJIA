const task = await useTaskSpace('qc-standards-menu-20261217')
const page = task.page('p1')
await page.reload()
await page.waitForFunction(()=>document.querySelector('.tabsbar .tab.active')?.innerText.includes('来料检验规范（组装）'))
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('切换语言')))
await page.click('loc=role:button[name="切换语言"]')
await page.waitForSelector('loc=role:menuitem[name="日本語 (ja)"]')
await page.click('loc=role:menuitem[name="日本語 (ja)"]')
await page.waitForFunction(()=>document.querySelector('.tabsbar .tab.active')?.innerText.includes('受入検査規格'))
console.log((await page.snapshot()).split('\n').filter(s=>/言語切替|受入検査規格/.test(s)))
await page.hover('.leftnav .nav-group.active')
await page.waitForFunction(()=>document.querySelector('.fly-card .card-body')?.innerText.includes('受入検査規格（材料）'))
const measure = () => page.evaluate(() => {
  const body = document.querySelector('.leftnav .fly-card .card-body')
  const bounds = body.getBoundingClientRect()
  const nodes = [...body.querySelectorAll('.card-item span, .card-group-title')]
  const groups = [...body.querySelectorAll('.card-group')].map(n => n.innerText.split('\n'))
  const clipped = nodes.filter(n => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1)
  return { width: innerWidth, right: bounds.right, bottom: bounds.bottom, height: innerHeight,
    overflow: body.scrollWidth - body.clientWidth, checked: nodes.length, clipped: clipped.map(n=>n.textContent),
    columns: getComputedStyle(body).gridTemplateColumns, groups: groups.slice(0,3) }
})
console.log(await measure())
await page.click('loc=role:button[name="言語切替"]')
await page.waitForSelector('loc=role:menuitem[name="简体中文"]')
await page.click('loc=role:menuitem[name="简体中文"]')
await page.waitForFunction(()=>document.querySelector('.tabsbar .tab.active')?.innerText.includes('来料检验规范（组装）'))
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('来料检验规范')))
