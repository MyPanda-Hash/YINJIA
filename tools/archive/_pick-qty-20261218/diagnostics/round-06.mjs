const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1.5, mobile: true })
console.log(await page.evaluate(() => ({
  active: document.activeElement.outerHTML.slice(0,180),
  code: document.querySelector('.mp-card .mp-row input')?.value,
  value:document.querySelector('.mp-qty input')?.value, state:window.pickTest,
  pos:document.querySelector('.mp-qty input')?.getBoundingClientRect().toJSON()
})))
console.log((await page.snapshot()).slice(0,1250))
