const task = await useTaskSpace('label-preference-20261223-1225')
const page = task.page('p1')
if(!(await page.snapshot()).includes('打印材料码'))await page.click('.tb-caret')
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('打印')||l.includes('材料码')).slice(0,12))
