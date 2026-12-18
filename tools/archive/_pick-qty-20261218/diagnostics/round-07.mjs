const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1.5, mobile: true })
const {fileURLToPath} = await import('node:url')
const shot = async name => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId, bounds: {windowState: 'normal'}})
  await page.evaluate(async () => {
    document.querySelector('.mp-qty').scrollIntoView({ block: 'center' })
    await document.fonts.ready
    await Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations === 1).map(a => a.finished.catch(() => {})))
  })
  await page.screenshot({path:fileURLToPath(new URL(name + '.png', import.meta.url))})
}
const read = () => page.evaluate(() => ({
  width:innerWidth, value:document.querySelector('.mp-qty input')?.value,
  batch:document.querySelector('.mp-batch-row .mp-bh-qty')?.textContent,
  message:document.querySelector('.mp-batches .mp-warn')?.textContent,
  focused:document.activeElement.matches('.mp-qty input')
}))
await shot('04-mobile-before')
console.log((await page.snapshot()).split('本轮实发')[1]?.slice(0,365))
await page.click('.mp-qty input')
console.log('点击',await read())
if ((await read()).focused) {
  await page.keyboard.type('36.125')
  console.log('正在输入',await read())
}
