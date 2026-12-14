const task = await createTaskSpace('production-trace-1441')
const page=task.page('p1')
await page.goto('http://127.0.0.1:5186/#/prod/plan/productionTrace')
console.log((await page.snapshot()).slice(0,1200))
