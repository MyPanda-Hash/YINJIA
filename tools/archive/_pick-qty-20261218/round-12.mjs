const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1.5, mobile: true })
const { default: assert } = await import('node:assert/strict')
const qty = '.mp-qty input'
const check = async (label, value, batch, focused = true) => {
  const state = await page.evaluate(s => ({
    value: document.querySelector(s).value,
    focused: document.activeElement === document.querySelector(s),
    batch: document.querySelector('.mp-batch-row .mp-bh-qty').textContent.trim(),
    checked: document.querySelector('.mp-batch-row input').checked,
    disabled: document.querySelector('.mp-qty .el-button--primary').disabled,
    errors: window.pickTest.errors
  }), qty)
  console.log(label, state)
  assert.deepEqual(state, { value, focused, batch, checked: true, disabled: value === '', errors: [] })
}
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
// 系统缩放会使浏览器接收的坐标与 CSS 像素不同。用一次不点击的移动核对比例。
await page.evaluate(() => {
  window.pointerY = null
  document.addEventListener('mousemove', e => { window.pointerY = e.clientY }, {once:true})
})
await page.mouse.move(100, 200, {label:'校准手机触屏坐标'})
const scale = 200 / await page.evaluate(() => window.pointerY)
if (!(scale > 0 && scale < 4)) throw Error('无法确认触摸坐标')
await page.cdp('Emulation.setTouchEmulationEnabled',{enabled:true})
const touchQty = async () => {
  const point = await page.evaluate(() => {
    const input = document.querySelector('.mp-qty input')
    const {x,y,width,height} = input.getBoundingClientRect()
    const point = {x:Math.round(x + width/2), y:Math.round(y + height/2)}
    if (document.elementFromPoint(point.x,point.y) !== input) throw Error('数量框被遮挡')
    return point
  })
  await page.cdp('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:point.x * scale, y:point.y * scale}] })
  await page.cdp('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] })
  await page.waitForFunction(() => document.activeElement.matches('.mp-qty input'), undefined, { timeout: 1500 })
}
await page.evaluate(() => window.__yjScanResult('0@MAT-01@LOT-A@1200000', true))
await page.waitForFunction(() => document.querySelector('.mp-qty input')?.value === '1025.143')
await check('扫码预填', '1025.143', '1025.143', false)
await shot('05-phone-prefill')
console.log((await page.snapshot()).split('本轮实发')[1]?.slice(0,325))
await touchQty()
await check('首次触摸', '', '—')
await shot('06-phone-clear')
await page.keyboard.type('36.125')
await check('输入中', '36.125', '36.125')
assert.equal(await page.evaluate(() => document.querySelector('.mp-batches .mp-warn')?.textContent || ''), '')
await page.keyboard.press('Tab')
await touchQty()
await check('再次触摸', '36.125', '36.125')
await shot('07-phone-keep')
console.log((await page.snapshot()).split('本轮实发')[1]?.slice(0,330))
