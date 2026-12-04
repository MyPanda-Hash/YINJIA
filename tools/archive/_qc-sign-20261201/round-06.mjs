// round-06.mjs — QC_BHZ（不合格品处理单-自制物料）：新增 → 五处责任人各填不同的人 → 部门勾选 → 保存
const task = await taskSpace('qc-sign-per-section-20261201')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_BHZ', { timeout: 30000 })
await page.waitForTimeout(4000)

const clickSide = (text) => page.evaluate((t) => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((x) => (x.innerText || '').trim() === t)
  if (!b) return false
  b.click()
  return true
}, text)

const snap = () => page.evaluate(() => ({
  docno: (document.body.innerText.match(/BHZ-\d{4}-\d{2}-\d{4}/) || [''])[0],
  signItems: [...document.querySelectorAll('.q-signitem')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  sectionSigns: [...document.querySelectorAll('.q-section .q-sign-input input')].map((i) => i.value),
  checks: [...document.querySelectorAll('.q-dept .q-checks')].map((c) => [...c.querySelectorAll('.q-check')].map((x) => x.innerText.trim())),
  toasts: [...document.querySelectorAll('.el-message')].map((m) => (m.innerText || '').replace(/\s+/g, ' ').trim()),
}))

console.log('新增点击 =', await clickSide('新增'))
await page.waitForTimeout(5000)
console.log('after 新增', JSON.stringify(await snap(), null, 2))

const names = ['赵描述', '赵原因', '赵性能', '赵处理', '赵改善']
const n = await page.evaluate((vals) => {
  const set = (el, v) => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('.q-section .q-sign-input input')]
  vals.forEach((v, i) => { if (ins[i]) set(ins[i], v) })
  return ins.length
}, names)
console.log('sign inputs =', n)
console.log('checks =', JSON.stringify(await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.q-dept .q-checks')]
  const pick = (gi, t) => {
    const g = groups[gi]
    if (!g) return false
    const el = [...g.querySelectorAll('.q-check')].find((x) => (x.innerText || '').includes(t))
    if (!el) return false
    el.click()
    return true
  }
  return groups.map((g) => g.querySelectorAll('.q-check').length)
})))
await page.waitForTimeout(400)
console.log('after fill', JSON.stringify(await snap(), null, 2))

console.log('保存点击 =', await clickSide('保存'))
await page.waitForTimeout(4000)
console.log('after 保存', JSON.stringify(await snap(), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-qc-sign-20261201/round-06.png' })
