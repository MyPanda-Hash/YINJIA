const task = await useTaskSpace('qc-standards-menu-20261217')
const page = task.page('p1')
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
await page.hover('.leftnav .nav-group.active')
await page.waitForFunction(()=> document.querySelector('.fly-card .card-body')?.innerText.includes('Incoming Inspection Standards (Materials)'))
console.log(await measure())
console.log((await page.snapshot()).split('\n').filter(s=>/button/.test(s)).slice(0,4))
