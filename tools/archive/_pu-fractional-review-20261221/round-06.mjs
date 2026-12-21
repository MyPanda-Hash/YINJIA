const task=await useTaskSpace('pu-fractional-review-20261221')
await task.page('p1').cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({keep:[]})
