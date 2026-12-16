const task = await useTaskSpace('wo-bom-tree-1216')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/prod/plan/woBomSheet')
await page.waitForFunction(()=>document.querySelector('.wbs-table tbody tr') || location.hash.includes('login'),undefined,{timeout:7000}).catch(()=>{})
console.log(await page.evaluate(()=>({
 hash:location.hash,
 count:document.querySelectorAll('.wbs-table tbody tr.el-table__row').length,
 tabs:document.querySelectorAll('.wbs-tabs, .scheduled-bom').length,
 header:document.querySelector('.wbs-card')?.innerText.slice(0,180),
 login:document.body.innerText.slice(0,36)
})))
console.log((await page.snapshot()).split('\n').filter(l=>/展开当前行|选择当前行|清空筛选/.test(l)).slice(0,3))
console.log(await page.evaluate(()=>[window.innerWidth,window.innerHeight,document.querySelector('.wbs-table tbody tr label')?.outerHTML.slice(0,100)]))
