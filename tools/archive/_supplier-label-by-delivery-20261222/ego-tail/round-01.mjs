const task = await createTaskSpace('label-reprint-tail-20261222')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/SUPPLIER_PU_ORDER?docNo=PO-2026-11-0012', { timeout: 30000 })
await page.waitForTimeout(4000)
if ((await page.url()).includes('/login')) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      if (!el) return
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(3000)
  await page.goto('http://127.0.0.1:8090/#/panelx/list/SUPPLIER_PU_ORDER', { timeout: 30000 })
  await page.waitForTimeout(4000)
}
await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((x) => (x.querySelector('.tb-main')?.textContent || '').includes('打印'))
  if (g) g.querySelector('.tb-caret')?.click()
})
await page.waitForTimeout(500)
const picked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').trim() === '打印材料码')
  if (!el) return false
  el.click()
  return true
})
if (!picked) throw new Error('打印材料码 item not found')
await page.waitForTimeout(4000)
const info = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  const txt = (dlg?.innerText || '')
  return {
    title: (dlg?.querySelector('.el-dialog__title')?.textContent || '').trim(),
    hasRecords: txt.includes('已打印记录（本订单）'),
    hasFixture: txt.includes('MQ-2026-11-0008'),
    scripts: [...document.scripts].map((s) => s.src).filter(Boolean),
    collisions: [...document.querySelectorAll('.el-collapse-item__header')].map((x) => (x.innerText || '').replace(/\s+/g, ' ').trim()),
  }
})
console.log(JSON.stringify(info, null, 2))
const clicked = await page.evaluate(() => {
  const dlgs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const dlg = dlgs[dlgs.length - 1]
  if (!dlg) return false
  const row = [...dlg.querySelectorAll('.el-table__body-wrapper tbody tr')].find((tr) => (tr.innerText || '').includes('MQ-2026-11-0008'))
  const btn = row ? [...row.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '重打') : null
  if (!btn) return false
  btn.click()
  return true
})
console.log('clicked=', clicked)
await page.waitForTimeout(800)
const prompt = await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.el-message-box')].filter((b) => b.offsetParent !== null)
  const b = boxes[boxes.length - 1]
  return {
    title: (b?.querySelector('.el-message-box__title')?.textContent || '').trim(),
    message: (b?.querySelector('.el-message-box__message')?.textContent || '').trim(),
    inputValue: b?.querySelector('input')?.value,
  }
})
console.log('prompt=', JSON.stringify(prompt, null, 2))
await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.el-message-box')].filter((b) => b.offsetParent !== null)
  const b = boxes[boxes.length - 1]
  const btn = b ? [...b.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '取消') : null
  if (btn) btn.click()
})
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
console.log('screenshot=', await page.screenshot({ path: 'C:/Users/Lenovo/ego/label-reprint-tail-20261222/round-01-label-reprint-copies.png' }))
