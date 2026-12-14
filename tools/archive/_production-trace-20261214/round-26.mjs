const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
await page.click('@290')
console.log((await page.snapshot()).slice(-430),await page.url())
