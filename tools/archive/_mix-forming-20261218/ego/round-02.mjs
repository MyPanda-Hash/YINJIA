const task = await useTaskSpace('mix-forming-20261218-1237')
const page = task.page('p1')
console.log((await page.snapshot()).slice(-1900))
