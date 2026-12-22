const task = await useTaskSpace('pu-split-offline-20261221')
const page = task.page('p1')
await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({keep:[]})
