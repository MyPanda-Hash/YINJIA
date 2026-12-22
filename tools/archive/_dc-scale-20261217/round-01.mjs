const task = await createTaskSpace('电子秤读数核对-1217-1645')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/dc/monitor')
console.log((await page.snapshot()).slice(-1850))
