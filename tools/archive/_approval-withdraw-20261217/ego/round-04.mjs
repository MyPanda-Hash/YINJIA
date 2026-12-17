const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
await page.click('@17')
console.log((await page.snapshot()).slice(-750))
