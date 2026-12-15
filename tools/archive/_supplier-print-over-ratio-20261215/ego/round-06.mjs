const task = await useTaskSpace('supplier-print-over-ratio-internal-20261215')
const page = task.page('p1')
const before = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null)
  if (!dlg) return null
  const inputs = [...dlg.querySelectorAll('input.el-input__inner')].filter((i) => i.value.includes('.'))
  return inputs.map((i) => i.value)
})
console.log('before=', JSON.stringify(before))
const set = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null)
  if (!dlg) return false
  const inp = [...dlg.querySelectorAll('input.el-input__inner')].find((i) => i.value === '20.00')
  if (!inp) return false
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, '25')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  inp.dispatchEvent(new Event('blur', { bubbles: true }))
  inp.blur()
  return true
})
console.log('set=', set)
await page.waitForTimeout(1000)
const after = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null)
  if (!dlg) return null
  const inputs = [...dlg.querySelectorAll('input.el-input__inner')].filter((i) => i.value.includes('.'))
  return {
    values: inputs.map((i) => i.value),
    foot: (dlg.querySelector('.pup-foot')?.innerText || '').replace(/\s+/g, ' ').trim(),
    tip: [...dlg.querySelectorAll('.pup-quota-tip')].map((x) => (x.textContent || '').trim()),
  }
})
console.log('after=', JSON.stringify(after, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/supplier-print-over-ratio-internal-20261215/03-internal-over-limit-clamped.png' }))
