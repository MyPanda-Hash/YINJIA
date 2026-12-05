// round-06(8090 打包版):hover 触发「生单 ▾」下拉 → 选「合单生单」→ 取表头与已退回列
const task = await taskSpace('merge-pick-returned-col-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://127.0.0.1:8090/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(7000)

// 勾 2 行
await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('tbody .el-checkbox__original, tbody input[type=checkbox]')].slice(0, 2)
  boxes.forEach((b) => { if (!b.checked) b.click() })
})
await page.waitForTimeout(2500)

// hover 生单(下拉是 hover 触发)
const hovered = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  if (!span) return false
  const trigger = span.closest('.el-dropdown') || span.parentElement
  for (const t of ['mouseenter', 'mouseover', 'pointerover', 'mousemove']) {
    trigger.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }))
  }
  return true
})
log('hover 生单 =', hovered)
await page.waitForTimeout(1800)

const menu = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const items = [...document.querySelectorAll('.el-dropdown-menu__item')].filter((e) => e.offsetParent !== null)
  return items.map((e) => norm(e.textContent))
})
log('下拉项 =', JSON.stringify(menu))

const mergeClick = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const hit = [...document.querySelectorAll('.el-dropdown-menu__item')]
    .find((e) => e.offsetParent !== null && norm(e.textContent) === '合单生单')
  if (!hit) return false
  hit.click()
  return true
})
log('点合单生单 =', mergeClick)
await page.waitForTimeout(5000)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const t = dialogs.find((d) => (d.textContent || '').includes('金蝶未入库')) || dialogs[dialogs.length - 1]
  if (!t) return { dialog: false, n: dialogs.length }
  const heads = [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const retIdx = heads.findIndex((h) => h.includes('已退回'))
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 6).map((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    return { 已退回: retIdx >= 0 ? (tds[retIdx]?.textContent || '').trim() : '(无列)', 行: tds.map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ') }
  })
  return { dialog: true, heads, retIdx, hasReturned: retIdx >= 0, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-returned-col-20261208/round-06.png' })
await task.finish({ keep: [] })
