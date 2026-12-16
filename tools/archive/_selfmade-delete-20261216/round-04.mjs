const task = await useTaskSpace('selfmade-delete-20261216-1315')
const page = task.page('p1')
console.log((await page.snapshot()).slice(-1150))
