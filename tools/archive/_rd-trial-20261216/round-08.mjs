const task = await useTaskSpace('rd-trial-20261216')
const page = task.page('p1')
console.log(await page.evaluate(()=>({rows:[...document.querySelectorAll('table.el-table__body tbody tr')].map(r=>[...r.cells].slice(0,6).map(c=>c.innerText)), recordCount:document.querySelectorAll('table.el-table__body tbody tr').length, keep:document.querySelector('[class*=bk-] input[role=spinbutton]')?.value})))
