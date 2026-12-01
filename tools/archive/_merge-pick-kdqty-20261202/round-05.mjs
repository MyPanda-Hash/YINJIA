// round-05:点「生单 ▾」→ 选「合单生单」→ 打开选单弹窗,读数量列
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.evaluate(() => { location.hash = '#/panelx/list/PU_ORDER' })
await page.waitForTimeout(6000)

const opened = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btns = [...document.querySelectorAll('button')]
  const gen = btns.find((b) => txt(b).startsWith('生单'))
  if (!gen) return { err: 'no 生单 button', btns: btns.map(txt).slice(0, 40) }
  gen.click()
  await sleep(900)
  const items = [...document.querySelectorAll('.el-dropdown-menu__item, .el-popper .el-dropdown-menu li')]
  const texts = items.map(txt)
  const merge = items.find((e) => txt(e).includes('合单生单'))
  if (merge) merge.click()
  await sleep(1500)
  return { genText: txt(gen), menuTexts: texts, clickedMerge: !!merge }
})
console.log('dropdown: ' + JSON.stringify(opened, null, 2))

await page.waitForTimeout(5000)
const dlg = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
  if (!box) return { err: 'dialog not open', allDialogs: [...document.querySelectorAll('.el-dialog')].map((d) => txt(d).slice(0, 60)) }
  const tables = [...box.querySelectorAll('.el-table')]
  const headers = tables.length ? [...tables[0].querySelectorAll('.el-table__header th')].map(txt) : []
  const bodyRows = tables.length ? [...tables[0].querySelectorAll('.el-table__body tbody tr')].slice(0, 4) : []
  const rows = bodyRows.map((tr) => [...tr.querySelectorAll('td')].map((td) => txt(td)))
  return { headers, rows, footer: txt(box.querySelector('.mpd-pager') || {}) }
})
console.log('dialog: ' + JSON.stringify(dlg, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-05.png' })
console.log('shot saved')
