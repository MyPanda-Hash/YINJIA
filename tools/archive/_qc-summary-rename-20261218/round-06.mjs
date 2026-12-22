const task = await useTaskSpace('qc-standards-menu-20261217')
const page = task.page('p1')
const inspect = () => page.evaluate(() => {
  const body = document.querySelector('.leftnav .fly-card .card-body')
  const all = [...body.querySelectorAll('.card-item span, .card-group-title')]
  const groups = [...body.querySelectorAll('.card-group')].map(n => n.innerText.split('\n'))
  const clipped = all.filter(n => n.scrollWidth>n.clientWidth+1 || n.scrollHeight>n.clientHeight+1)
  return { width: innerWidth, overflow: body.scrollWidth-body.clientWidth, items: body.querySelectorAll('.card-item').length,
    clipped:clipped.map(n=>n.textContent), groups:groups.slice(0,3)}
})
const change = async (button, language, title) => {
  await page.click('loc=role:button[name="'+button+'"]')
  await page.waitForSelector('loc=role:menuitem[name="'+language+'"]')
  await page.click('loc=role:menuitem[name="'+language+'"]')
  await page.waitForFunction(t=>document.querySelector('.tabsbar .tab.active')?.innerText.trim()===t,title)
  console.log((await page.snapshot()).split('\n').filter(s=>/Switch language|言語切替|切换语言|Inspection Summary|検査データ集計表|检验数据汇总表/.test(s)).slice(0,6))
  await page.hover('.leftnav .nav-group.active')
  await page.waitForFunction(t=>document.querySelector('.fly-card .card-body')?.innerText.includes(t),title)
  const result = await inspect()
  console.log(result.groups[1], result.clipped)
  if(result.groups[1].length!==4 || result.clipped.length) throw Error('菜单项数量或显示有误')
}
await change('切换语言','English (en)','Inspection Summary (External)')
await change('Switch language','日本語 (ja)','検査データ集計表（外部調達）')
await change('言語切替','简体中文','检验数据汇总表（外部来料）')
