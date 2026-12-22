const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1.5, mobile: true })
await page.cdp('Emulation.setTouchEmulationEnabled',{enabled:true})
const touchQty = async () => {
  const point = await page.evaluate(() => {
    const input = document.querySelector('.mp-qty input')
    const {x,y,width,height} = input.getBoundingClientRect()
    const point = {x:Math.round(x + width/2), y:Math.round(y + height/2)}
    if (document.elementFromPoint(point.x,point.y) !== input) throw Error('数量框被遮挡')
    return point
  })
  await page.cdp('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:point.x / 0.8, y:point.y / 0.8}] })
  await page.cdp('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] })
  await page.waitForFunction(() => document.activeElement.matches('.mp-qty input'), undefined, { timeout: 1500 })
}
await page.evaluate(() => document.querySelector('.mp-qty input').scrollIntoView({block:'center'}))
console.log((await page.snapshot()).split('本轮实发')[1]?.slice(0,310))
await touchQty().catch(e=>console.log(e.message))
console.log('触摸',await page.evaluate(()=>({events:window.clickLog.slice(-6),value:document.querySelector('.mp-qty input').value})))
if(await page.evaluate(()=>document.activeElement.matches('.mp-qty input'))) {
  await page.keyboard.type('36.125')
  console.log('录入中',await page.evaluate(() => ({
    value:document.querySelector('.mp-qty input').value, batch:document.querySelector('.mp-batch-row .mp-bh-qty').textContent,
    message:document.querySelector('.mp-batches .mp-warn')?.textContent, focused:document.activeElement.matches('.mp-qty input')
  })))
}
