const task = await createTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_FIRST_INSP')
console.log((await page.snapshot()).slice(0,850))
