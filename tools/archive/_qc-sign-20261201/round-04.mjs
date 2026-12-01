// round-04.mjs — QC_SCP（试产材料使用申请单）：新增 → 表头责任人/两处落款各填不同名字 → 部门勾选 → 保存
const task = await taskSpace('qc-sign-per-section-20261201')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_SCP', { timeout: 30000 })
await page.waitForTimeout(4000)

const clickSide = (text) => page.evaluate((t) => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((x) => (x.innerText || '').trim() === t)
  if (!b) return false
  b.click()
  return true
}, text)

const setVal = () => {}

const snap = () => page.evaluate(() => ({
  docno: (document.body.innerText.match(/SCP-\d{4}-\d{2}-\d{4}/) || [''])[0],
  signItems: [...document.querySelectorAll('.q-signitem')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  headResp: (() => {
    const pair = [...document.querySelectorAll('.q-pair')].find((p) => (p.querySelector('.q-label') || {}).innerText && p.querySelector('.q-label').innerText.trim() === '责任人')
    const i = pair && pair.querySelector('input')
    return i ? i.value : null
  })(),
  sectionSigns: [...document.querySelectorAll('.q-section .q-sign-input input')].map((i) => i.value),
  checks: [...document.querySelectorAll('.q-dept .q-checks')].map((c) => [...c.querySelectorAll('.q-check')].map((x) => x.innerText.trim())),
  toasts: [...document.querySelectorAll('.el-message')].map((m) => (m.innerText || '').replace(/\s+/g, ' ').trim()),
}))

const fillInputs = (values) => page.evaluate((vals) => {
  const set = (el, v) => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const out = {}
  const pair = [...document.querySelectorAll('.q-pair')].find((p) => (p.querySelector('.q-label') || {}).innerText && p.querySelector('.q-label').innerText.trim() === '责任人')
  const hi = pair && pair.querySelector('input')
  if (hi) { set(hi, vals.head); out.head = true }
  const sis = [...document.querySelectorAll('.q-section .q-sign-input input')]
  if (sis[0]) { set(sis[0], vals.s1); out.s1 = true }
  if (sis[1]) { set(sis[1], vals.s2); out.s2 = true }
  return out
}, values)

const clickChecks = () => page.evaluate(() => {
  const groups = [...document.querySelectorAll('.q-dept .q-checks')]
  const pick = (gi, t) => {
    const g = groups[gi]
    if (!g) return false
    const el = [...g.querySelectorAll('.q-check')].find((x) => (x.innerText || '').includes(t))
    if (!el) return false
    el.click()
    return true
  }
  return { g0: pick(0, '同意使用'), g1: pick(1, '不同意使用'), g2: pick(2, '同意使用') }
})

console.log('新增点击 =', await clickSide('新增'))
await page.waitForTimeout(5000)
console.log('after 新增', JSON.stringify(await snap(), null, 2))

console.log('fill =', JSON.stringify(await fillInputs({ head: '李四甲', s1: '李四乙', s2: '李四丙' })))
console.log('checks =', JSON.stringify(await clickChecks()))
await page.waitForTimeout(500)
console.log('after fill', JSON.stringify(await snap(), null, 2))

console.log('保存点击 =', await clickSide('保存'))
await page.waitForTimeout(4000)
console.log('after 保存', JSON.stringify(await snap(), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-qc-sign-20261201/round-04.png' })
