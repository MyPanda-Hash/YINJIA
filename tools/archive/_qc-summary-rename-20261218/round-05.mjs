const task = await useTaskSpace('qc-standards-menu-20261217')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(s=>/完成|正在检验|共 [0-9]|暂无|切换语言|查询|筛选|日期|检验中/.test(s)).slice(0,18))
console.log(await page.evaluate(()=>({tables:[...document.querySelectorAll('.el-table')].filter(t=>t.offsetWidth).map(t=>({rows:t.querySelectorAll('tbody tr').length,cols:t.querySelectorAll('th').length,empty:t.querySelector('.el-table__empty-text')?.innerText})),filters:[...document.querySelectorAll('input')].filter(n=>n.offsetWidth).map(n=>[n.placeholder,n.type,n.value.length>0]).slice(0,9)})))
