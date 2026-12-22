const name = 'pick-main-material-20261104-batch-availability-20261218'
const task = await useTaskSpace(name)
const page = task.page('p1')

await task.finish({keep:[]})
