const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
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
await check('扫码预填', '1025.143', '1025.143', false)
await shot('01-prefill')
await page.click(qty)
await check('首次点击', '', '—')
await shot('02-clear')
await page.keyboard.type('36.125')
await page.click(qty)
assert.equal(await page.evaluate(s => document.querySelector(s).value, qty), '36.125')
await page.press(qty, 'Tab')
await page.click(qty)
await check('失焦再点保留手填值', '36.125', '36.125')
await shot('03-keep')
console.log((await page.snapshot()).split('本轮实发').slice(0,2).join('本轮实发').slice(-800))
