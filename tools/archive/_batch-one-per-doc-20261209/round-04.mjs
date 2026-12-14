// round-04:紧凑读数 + 实测「可改」(输入框改成 20261209-99,行上跟着变)
const task = await taskSpace('po-label-batch-one-20261209')
const page = task.page('p1')

const before = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => /打印材料码/.test(x.textContent || ''))
  const inp = d?.querySelector('.mlq-batch-inp input')
  const rows = [...(d?.querySelectorAll('.el-table') || [])][0]?.querySelectorAll('tbody tr') || []
  return {
    title: (d?.querySelector('.el-dialog__title')?.textContent || '').trim(),
    bar: (d?.querySelector('.mlq-bar')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    input: inp ? { value: inp.value, readonly: inp.readOnly, disabled: inp.disabled } : null,
    rowBatch: [...rows].slice(0, 3).map((tr) => (tr.querySelectorAll('td')[2]?.textContent || '').trim()),
  }
})
console.log('BEFORE ' + JSON.stringify(before))

// 改号:模拟人工输入(触发 input 事件让 v-model 收到)
const typed = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => /打印材料码/.test(x.textContent || ''))
  const inp = d?.querySelector('.mlq-batch-inp input')
  if (!inp) return 'no-input'
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setVal.call(inp, '20261209-99')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  return 'typed'
})
console.log('type: ' + typed)
await page.waitForTimeout(700)

const after = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => /打印材料码/.test(x.textContent || ''))
  const rows = [...(d?.querySelectorAll('.el-table') || [])][0]?.querySelectorAll('tbody tr') || []
  return {
    input: d?.querySelector('.mlq-batch-inp input')?.value,
    rowBatch: [...rows].slice(0, 3).map((tr) => (tr.querySelectorAll('td')[2]?.textContent || '').trim()),
  }
})
console.log('AFTER ' + JSON.stringify(after))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-label-batch-one-20261209/round-04.png' })
