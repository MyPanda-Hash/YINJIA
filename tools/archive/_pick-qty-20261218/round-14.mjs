const base = 'pick-main-material-20261104'
const alt = base + '-qty-20261218'
const task = await useTaskSpace((await listTaskSpaces()).some(s => s.name === alt) ? alt : base)
const page = task.page('p1')
// 在扫码成功后第一个绘制帧就开始编辑，检查 120 ms 的扫码回焦不会打断输入。
const {default:assert} = await import('node:assert/strict')
const result = await page.evaluate(async () => {
  const old = document.querySelector('.mp-qty input')
  const start = performance.now()
  window.__yjScanResult('0@MAT-01@LOT-A@1200000', true)
  await new Promise(requestAnimationFrame)
  const input = document.querySelector('.mp-qty input')
  if (!input || old === input) throw Error('新扫码未完成')
  input.focus()
  input.click()
  return { at: performance.now(), delay: performance.now() - start }
})
assert.ok(result.delay < 120)
await page.waitForFunction(t => performance.now() - t >= 150, result.at)
const actual = await page.evaluate(() => {
  const input = document.querySelector('.mp-qty input')
  return { focused: document.activeElement === input, value: input.value, errors:window.pickTest.errors }
})
console.log({firstClickMs:result.delay,...actual})
assert.deepEqual(actual, {focused:true, value:'', errors:[]})
