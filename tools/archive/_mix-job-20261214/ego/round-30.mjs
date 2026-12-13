const task = await useTaskSpace('mix-job-20261214')
const page = task.page('p1')
await task.finish({ keep: [] })
