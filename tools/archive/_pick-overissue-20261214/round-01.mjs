const task = await createTaskSpace('仓库超发验证-1214')
const page = task.page('p1')
await page.goto('http://localhost:5173/overissue-check-1214.html')
console.log(await page.snapshot())
