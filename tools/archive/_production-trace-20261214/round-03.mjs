const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
console.log((await page.snapshot()).slice(1170,2300))
