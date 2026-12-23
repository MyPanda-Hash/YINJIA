const task=await useTaskSpace('报工日汇总-20261223-1320')
const page=task.page('p1')
console.log(await page.evaluate(()=>document.querySelector('.work-summary .el-pagination')?.outerHTML.slice(-680)))
