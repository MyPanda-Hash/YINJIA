// round-04: 先勾选行(生单按钮要选中后才出现)→ 生单下拉 → 合单生单 → 取「已退回」列
const task = await taskSpace('merge-pick-returned-col-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(6000)

// 勾选前 2 行的复选框
const checked = await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('tbody .el-checkbox__original, tbody input[type=checkbox]')]
  const usable = boxes.slice(0, 2)
  usable.forEach((b) => { if (!b.checked) b.click() })
  return { total: boxes.length, clicked: usable.length }
})
log('checkbox:', JSON.stringify(checked))
await page.waitForTimeout(2500)

const btns = await page.evaluate(() => [...document.querySelectorAll('button')]
  .map((b) => (b.textContent || '').replace(/\s+/g, '')).filter(Boolean).slice(0, 60))
log('buttons now:', JSON.stringify(btns))

const opened = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const gen = [...document.querySelectorAll('button')].find((b) => norm(b.textContent) === '生单')
  if (!gen) return { ok: false }
  gen.click()
  return { ok: true }
})
log('生单 click:', JSON.stringify(opened))
await page.waitForTimeout(1500)

const merge = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const items = [...document.querySelectorAll('.el-dropdown-menu__item')].filter((e) => e.offsetParent !== null)
  const names = items.map((e) => norm(e.textContent))
  const hit = items.find((e) => norm(e.textContent) === '合单生单')
  if (!hit) return { ok: false, names }
  hit.click()
  return { ok: true, names }
})
log('合单生单:', JSON.stringify(merge))
await page.waitForTimeout(4500)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const t = dialogs.find((d) => (d.textContent || '').includes('金蝶未入库')) || dialogs[dialogs.length - 1]
  if (!t) return { dialog: false, visibleDialogs: dialogs.length, texts: dialogs.map((d) => (d.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)) }
  const heads = [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const retIdx = heads.findIndex((h) => h.includes('已退回'))
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 8).map((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    return { 已退回: retIdx >= 0 ? (tds[retIdx]?.textContent || '').trim() : '(无列)', 全部: tds.map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ') }
  })
  return { dialog: true, heads, retIdx, hasReturned: retIdx >= 0, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-returned-col-20261208/round-04.png' })
await task.finish({ keep: [] })
