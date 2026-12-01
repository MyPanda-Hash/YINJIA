// round-03.mjs — QC_JJF 新增草稿 → 填责任人 → 勾选部门意见 → 保存
const task = await taskSpace('qc-sign-per-section-20261201')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_JJF', { timeout: 30000 })
await page.waitForTimeout(4000)

const clickSide = (text) => page.evaluate((t) => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((x) => (x.innerText || '').trim() === t)
  if (!b) return false
  b.click()
  return true
}, text)

const setInput = (selector, value) => page.evaluate(([sel, v]) => {
  const el = document.querySelector(sel)
  if (!el) return false
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}, [selector, value])

const clickCheck = (groupIdx, optionText) => page.evaluate(([gi, t]) => {
  const groups = [...document.querySelectorAll('.q-dept .q-checks')]
  const g = groups[gi]
  if (!g) return false
  const el = [...g.querySelectorAll('.q-check')].find((x) => (x.innerText || '').includes(t))
  if (!el) return false
  el.click()
  return true
}, [groupIdx, optionText])

const snap = () => page.evaluate(() => ({
  docno: (document.body.innerText.match(/JJF-\d{4}-\d{2}-\d{4}/) || [''])[0],
  signItems: [...document.querySelectorAll('.q-signitem')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  respVal: (document.querySelector('.q-sign-input input') || {}).value || '',
  checks: [...document.querySelectorAll('.q-dept .q-checks')].map((c) => [...c.querySelectorAll('.q-check')].map((x) => x.innerText.trim())),
  sideBtns: [...document.querySelectorAll('.as-side-btn')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
  toasts: [...document.querySelectorAll('.el-message')].map((m) => (m.innerText || '').replace(/\s+/g, ' ').trim()),
}))

console.log('新增点击 =', await clickSide('新增'))
await page.waitForTimeout(5000)
console.log('after 新增', JSON.stringify(await snap(), null, 2))

console.log('fill 责任人 =', await setInput('.q-sign-input input', '张三测试'))
console.log('性能→不同意使用 =', await clickCheck(0, '不同意使用'))
console.log('品质部→同意使用 =', await clickCheck(2, '同意使用'))
await page.waitForTimeout(600)
console.log('after fill', JSON.stringify(await snap(), null, 2))

console.log('保存点击 =', await clickSide('保存'))
await page.waitForTimeout(4000)
console.log('after 保存', JSON.stringify(await snap(), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-qc-sign-20261201/round-03.png' })
