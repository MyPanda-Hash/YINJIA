const task = await useTaskSpace('label-preference-20261223-1225')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(l=>/打印|订单|物料|领料/.test(l)).slice(0,24))
