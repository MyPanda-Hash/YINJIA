const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
console.log((await page.snapshot()).split('\n').filter(s=>/English|日本語|简体中文/.test(s)))
