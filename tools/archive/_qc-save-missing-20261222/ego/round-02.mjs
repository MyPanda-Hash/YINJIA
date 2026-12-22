const task = await useTaskSpace('qc-save-missing-20261222')
const page = task.page('p1')
console.log((await page.snapshot({ scope: 'full_page' })).slice(0, 2000))
