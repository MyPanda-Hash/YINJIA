const task = await useTaskSpace('mobile-slip-release-20261223-0051')
const page = task.page('p1')
await page.cdp('Network.enable', {})
await page.cdp('Network.setBlockedURLs', { urls: ['*/api/*'] })
await page.cdp('Emulation.setDeviceMetricsOverride', { width:410, height:880, deviceScaleFactor:1, mobile:true })
if (!await page.evaluate(() => window.slipMock?.factory === 'YJ_TEST' && window.XMLHttpRequest.name === 'FixtureXHR')) throw new Error('Missing test fixtures')
await page.evaluate(() => {
  window.trace = []
  const p = XMLHttpRequest.prototype, original = p.send
  p.send = function(body) { window.trace.push([this.path, body ? JSON.parse(body)?.panelCode : '']); return original.call(this,body) }
})
await page.snapshot()
await page.press('.mo-scanbar input','Enter')
console.log(await page.evaluate(() => window.trace))
console.log(await page.evaluate(() => ({
  value:document.querySelector('.mo-scanbar input')?.value,
  scan:document.querySelectorAll('.mo-scan').length,
  qty:document.querySelectorAll('.mo-qty input').length,
  mock:window.slipMock
})))
console.log(await page.snapshot())
