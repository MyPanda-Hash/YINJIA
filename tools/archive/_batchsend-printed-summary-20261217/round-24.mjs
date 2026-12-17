const task = await useTaskSpace('batchsend-printed-summary-20261217')
await task.finish({ keep: [] })
console.log('finished')
