const task = await useTaskSpace('rd-trial-20261216')
const page = task.page('p1')
await task.finish({ keep: [] })
