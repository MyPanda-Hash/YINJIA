const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
console.log((await page.snapshot()).slice(-1700))
