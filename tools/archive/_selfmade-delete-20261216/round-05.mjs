const task = await useTaskSpace('selfmade-delete-20261216-1315')
const page = task.page('p1')
await page.click('form .el-select')
console.log((await page.snapshot()).slice(-470))
