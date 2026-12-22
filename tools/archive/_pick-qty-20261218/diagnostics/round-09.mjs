const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1.5, mobile: true })
console.log(await page.evaluate(() => {
  const q = document.querySelector('.mp-qty input')
  q.scrollIntoView({block:'center'})
  window.clickLog = []
  for(const t of ['pointerdown','touchstart','click','focusin','focusout']) document.addEventListener(t,e=>window.clickLog.push([t,e.target?.className, e.clientX||e.touches?.[0]?.clientX, e.clientY||e.touches?.[0]?.clientY]),true)
  return { rect:q.getBoundingClientRect().toJSON(), active:document.activeElement.tagName, val:q.value, dpr:devicePixelRatio, zoom:visualViewport.scale, size:[innerWidth,innerHeight] }
}))
console.log((await page.snapshot()).split('本轮实发')[1]?.slice(0,300))
await page.click('.mp-qty input')
console.log(await page.evaluate(() => ({ events:window.clickLog, active:document.activeElement.outerHTML.slice(0,125), val:document.querySelector('.mp-qty input')?.value })))
