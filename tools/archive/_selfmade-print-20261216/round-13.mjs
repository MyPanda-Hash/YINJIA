const task = await useTaskSpace('selfmade-print-20261216-01')
const page = task.page('p1')
await task.finish({keep:[]})
