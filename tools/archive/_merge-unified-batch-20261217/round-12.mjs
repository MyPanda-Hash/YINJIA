const task = await useTaskSpace('merge-unified-batch-20261217');
await task.finish({ keep: [] });
console.log('finished');
