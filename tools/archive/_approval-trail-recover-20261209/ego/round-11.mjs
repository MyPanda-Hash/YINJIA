const task = await taskSpace('yinjia-approval-ui-20261209b')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/login', { timeout: 60000 })
await page.waitForTimeout(3500)
await page.evaluate(() => {
  const setVal = (el, v) => {
    if (!el) return false
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('登录账号')), 'admin')
  setVal(ins.find((i) => (i.placeholder || '').includes('登录密码')), '123456')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
})
await page.waitForTimeout(7000)

await page.goto('http://36.140.66.163:8090/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-12-0029', { timeout: 60000 })
await page.waitForTimeout(9000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

console.log(JSON.stringify(await page.evaluate(() => {
  const txt = (document.body.innerText || '').replace(/\s+/g, ' ')
  return { hasDoc: txt.includes('JYSJ-2026-12-0029'), head: txt.slice(0, 240) }
}), null, 2))

const clicked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && (e.textContent || '').trim() === '审批情况')
  if (!el) return false
  ;(el.closest('button, a, li, div') || el).click()
  return true
})
console.log('clicked=' + clicked)
await page.waitForTimeout(4500)
console.log(JSON.stringify(await page.evaluate(() => {
  const vis = [...document.querySelectorAll('.el-dialog')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 400)).filter(Boolean)
  return { dialogs: vis }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/yinjia-approval-ui-20261209b/round-11.png' })
await task.finish({ keep: [] })
