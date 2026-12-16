const task = await useTaskSpace('selfmade-print-20261216-01')
const page = task.page('p1')
console.log(await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes('/i18n/index') || n.includes('/selfmadeLabel') || n.includes('printChannel.js'))))
