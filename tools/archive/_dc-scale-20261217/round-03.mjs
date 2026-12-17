const task = await useTaskSpace('电子秤读数核对-1217-1645')
const page = task.page('p1')
console.log((await page.snapshot()).slice(0,780))
