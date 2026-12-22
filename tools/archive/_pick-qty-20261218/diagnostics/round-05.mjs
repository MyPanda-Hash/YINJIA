const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1.5, mobile: true })
await page.evaluate(() => window.__yjScanResult('0@MAT-01@LOT-A@1200000', true))
await page.waitForFunction(() => document.querySelector('.mp-qty input')?.value === '1025.143')
console.log((await page.snapshot({scope:'full_page'})).split('本轮实发')[1].slice(0,350))
await page.click('.mp-qty input')
await page.keyboard.type('36.125')
console.log(await page.evaluate(() => ({
  width:innerWidth, value:document.querySelector('.mp-qty input').value,
  batch:document.querySelector('.mp-batch-row .mp-bh-qty').textContent,
  message:document.querySelector('.mp-batches .mp-warn')?.textContent,
  focused:document.activeElement.matches('.mp-qty input')
})))
