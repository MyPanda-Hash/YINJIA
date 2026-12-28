const task = await createTaskSpace('yj-photo-20261228-1207')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/rd/selfmadeQuery', {timeout:30000})
console.log((await page.snapshot()).slice(0,1400))
