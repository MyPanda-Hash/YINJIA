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
const scan = async (code) => {
  const before = await page.evaluate(() => window.pickTest.scans)
  await page.evaluate(code => window.__yjScanResult('0@' + code + '@LOT-A@1200000', true), code)
  await page.waitForFunction(n => window.pickTest.scans > n && !!document.querySelector('.mp-qty input'), before)
  console.log((await page.snapshot({scope:'full_page'})).split('本轮实发')[1].slice(0,300))
}
await scan('MAT-01')
await check('同料重扫', '1025.143', '1025.143', false)
await page.click(qty)
await check('同料首次清空', '', '—')
await scan('MAT-02')
await check('换料带出暂存', '75', '75', false)
await page.click(qty)
await check('清空不会写入 0', '', '—')
await page.keyboard.type('0')
await check('主动输入 0 仍可按原规则撤回暂存', '0', '—')
await page.click('.mp-qty .el-button:not(.el-button--primary)')
await page.waitForSelector(qty, {state:'hidden'})
await scan('MAT-01')
await page.click('.mp-qty [aria-label="decrease number"]')
await page.click(qty)
await check('先点减号，再点输入框', '1024.143', '1024.143')
await scan('MAT-02')
await page.focus(qty)
await page.keyboard.press('ControlOrMeta+a')
await page.keyboard.type('22')
await page.press(qty, 'Tab')
await page.click(qty)
await check('未点击先编辑也保留', '22', '22')
console.log(await page.evaluate(() => window.pickTest))
