const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1.5, mobile: true })
console.log((await page.cdp('Page.getLayoutMetrics')).cssVisualViewport)
console.log(await page.evaluate(()=>({ test:window.pickTest, qty:document.querySelector('.mp-qty input')?.value, canScan:typeof window.__yjScanResult })))
console.log((await page.snapshot()).slice(0,700))
