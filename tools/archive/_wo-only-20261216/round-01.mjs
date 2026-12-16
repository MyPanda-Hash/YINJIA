const name = 'wo-bom-tree-1216'
const space = (await listTaskSpaces()).find(s => s.name === name && s.ownership !== 'closed')
const task = space ? await useTaskSpace(name) : await createTaskSpace(name)
const page = task.page('p1')
await page.goto('http://localhost:5173/?mobile=0#/prod/plan/woBomSheet?summary=1&keyword=GD-2026-12-0007')
await page.waitForFunction(()=>document.querySelector('.wbs-table tbody tr') || location.hash.includes('login'),undefined,{timeout:7000}).catch(()=>{})
console.log(await page.evaluate(()=>({
 hash:location.hash,
 count:document.querySelectorAll('.wbs-table tbody tr.el-table__row').length,
 tabs:document.querySelectorAll('.wbs-tabs, .scheduled-bom').length,
 header:document.querySelector('.wbs-card')?.innerText.slice(0,180),
 login:document.body.innerText.slice(0,36)
})))
console.log((await page.snapshot()).split('\n').filter(l=>/展开当前行|选择当前行|清空筛选/.test(l)).slice(0,3))
