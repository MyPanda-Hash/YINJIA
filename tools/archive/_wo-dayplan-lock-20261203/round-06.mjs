const task = await taskSpace('wol-dayplan-lock-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/prod/plan/workOrderBoard', { timeout: 30000 })
await page.waitForTimeout(5000)

// 把顶部开工日期改到 2026-11-24(测试库该日 2号车间有排产明细)
const setDate = await page.evaluate(() => {
  const inp = document.querySelector('.el-date-editor input')
  if (!inp) return { ok: false, reason: 'date input not found' }
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, '2026-11-24')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  inp.blur()
  return { ok: true, value: inp.value }
})
console.log('set date:', JSON.stringify(setDate))
await page.waitForTimeout(4000)

const left = await page.evaluate(() => ({
  value: (document.querySelector('.el-date-editor input') || {}).value,
  lines: [...document.querySelectorAll('.wb-line')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 10),
  hasLine: [...document.querySelectorAll('.wb-line')].some((e) => (e.innerText || '').includes('2号车间')),
}))
console.log('left:', JSON.stringify(left))
if (!left.hasLine) {
  console.log('2号车间 not visible, stop')
  await task.finish({ keep: [] })
}

// 选 2号车间
await page.evaluate(() => {
  const el = [...document.querySelectorAll('.wb-line')].find((e) => (e.innerText || '').includes('2号车间'))
  if (el) el.click()
})
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const clickCell = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('th')]
  const idx = ths.findIndex((t) => (t.innerText || '').replace(/\s+/g, '').replace(/-/g, '').includes('1105'))
  if (idx < 0) return { ok: false, reason: 'th 11-05 not found', ths: ths.map((t) => (t.innerText || '').trim()).slice(0, 60) }
  const tr = [...document.querySelectorAll('tr')].find((x) => (x.innerText || '').includes('GD-2026-10-0228') && x.children.length > idx)
  if (!tr) return { ok: false, reason: 'row not found' }
  const el = tr.children[idx] && tr.children[idx].querySelector('.dp-plan, .dp-out-fill')
  if (!el) return { ok: false, reason: 'cell not found', html: tr.children[idx].innerHTML.slice(0, 100) }
  const before = el.textContent.trim()
  const cls = el.className
  el.click()
  return { ok: true, idx, before, cls }
})
await page.waitForTimeout(600)
const after = await page.evaluate(() => ({
  hasInput: !!document.querySelector('.dp-input'),
  msg: (document.querySelector('.el-message') || {}).innerText || '',
  lockedCells: document.querySelectorAll('.dp-plan.locked').length,
}))
console.log('board click:', JSON.stringify({ ...clickCell, ...after }))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-dayplan-lock-20261203/round-06-board-locked.png', fullPage: false })
await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
await task.finish({ keep: [] })
