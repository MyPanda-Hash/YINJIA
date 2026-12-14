const task = await useTaskSpace('仓库超发验证-1214')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(l=>/input|textbox|查询/.test(l)))
console.log(await page.evaluate(()=>Array.from(document.querySelectorAll('input'),x=>x.outerHTML.slice(0,260))))
