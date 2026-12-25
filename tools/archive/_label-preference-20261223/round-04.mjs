const task = await useTaskSpace('label-preference-20261223-1225')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').slice(0,50).join('\n'))
