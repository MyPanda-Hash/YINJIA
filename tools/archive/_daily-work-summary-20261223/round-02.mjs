const task = await useTaskSpace('报工日汇总-20261223-1320')
const page = task.page('p1')
console.log(await page.evaluate(()=>({count:document.querySelector('.report-count')?.innerText,columns:[...document.querySelectorAll('thead th')].map(x=>x.innerText).slice(0,22),foot:document.querySelector('tfoot')?.innerText})))
await page.click('loc=role:button[name="报工汇总"]')
await page.waitForFunction(()=>document.querySelector('.work-summary tbody,.work-summary [role=alert],.work-summary .el-empty'))
console.log(await page.evaluate(()=> {
 const root=document.querySelector('.work-summary')
 const groups=[...root.querySelectorAll('tbody')]
 const num=el=>Number(el.innerText.replaceAll(',',''))
 return {totals:root.querySelector('.totals')?.innerText,groups:groups.length,multi:groups.filter(g=>g.rows.length>1).length,errors:groups.filter(g=>Math.abs([...g.querySelectorAll('td.qty:not(.subtotal)')].reduce((a,b)=>a+num(b),0)-num(g.querySelector('.subtotal')))>0.0000001).length}
}))
