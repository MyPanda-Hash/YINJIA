const task = await createTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
await page.goto('http://127.0.0.1:5173/#/login')
console.log((await page.snapshot()).slice(0,450))
