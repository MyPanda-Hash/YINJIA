const task = await useTaskSpace('qc-tci-code-20261214')
const page = task.page('p1')
await task.finish({ keep: [] })
