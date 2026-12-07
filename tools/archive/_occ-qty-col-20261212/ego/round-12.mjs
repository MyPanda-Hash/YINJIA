const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 60000 })
await page.waitForTimeout(6000)

// 模糊搜索订单号
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))
  }
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '') === '模糊搜索')
  if (inp) setVal(inp, 'YJ-20261111-06')
})
await page.waitForTimeout(3500)

// 点「生单」主按钮
const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
console.log('box=' + JSON.stringify(box))
if (box) await page.mouse.click(box.x, box.y, { label: '打开生单对话框' })
await page.waitForTimeout(3500)

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('分批送料'))
  if (!dlg) return { err: 'no dialog', dialogs: [...document.querySelectorAll('.el-dialog__title')].map((t) => txt(t)) }
  return {
    title: txt(dlg.querySelector('.el-dialog__title')),
    headers: [...dlg.querySelectorAll('.el-table')].map((t) => [...t.querySelectorAll('.el-table__header th')].map((th) => txt(th))),
    rows: [...dlg.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => {
      const tag = tr.querySelector('.el-tag')
      return { tip: tag ? (tag.getAttribute('title') || '') : '', cells: [...tr.querySelectorAll('td')].map((td) => txt(td)) }
    }),
  }
})
console.log(JSON.stringify(out, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-12-prod-dialog.png' })
