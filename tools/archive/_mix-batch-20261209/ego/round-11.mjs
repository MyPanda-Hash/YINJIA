// round-11:最大混料重量「输入即记住」:没有保存按钮;输入 10 不点任何按钮 → 自动落库、刷新不丢
const task = await taskSpace('mix-batch-20261209')
const page = await task.newPage()
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-12-0017&line=1', { timeout: 30000 })
await page.waitForTimeout(3000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

out.buttons = await page.evaluate(() => [...document.querySelectorAll('.mp-weight button')].map((b) => (b.textContent || '').trim()))
await page.evaluate(() => {
  const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('50（kg）'))
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(el, '10')
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(2200) // 防抖 800ms + 落库 + 重拉
out.afterType = await page.evaluate(() => ({
  state: (document.querySelector('.mp-weight-state') || {}).innerText || '',
  card: ([...document.querySelectorAll('.mp-card')][1] || {}).innerText || '',
  lines: [...document.querySelectorAll('.mp-line')].map((l) => (l.innerText || '').replace(/\s+/g, ' ').trim()),
}))
// 刷新:不点保存也不丢
await page.reload({ timeout: 30000 })
await page.waitForTimeout(2800)
out.afterReload = await page.evaluate(() => ({
  input: ([...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('50（kg）')) || {}).value || '',
  card: ([...document.querySelectorAll('.mp-card')][1] || {}).innerText || '',
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-11.png', fullPage: true })
await task.finish({ keep: [] })
