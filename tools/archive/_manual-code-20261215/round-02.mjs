const task = await useTaskSpace('yinjia-manual-code-20261215')
const page = task.page('p1')
console.log(await page.snapshot())
console.log(await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.responseStatus>=400).map(e=>e.name).slice(0,8)))
