// round-05: 定位「生单」控件真实形态(不是 <button>),再开合单弹窗
const task = await taskSpace('merge-pick-returned-col-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(6000)

await page.evaluate(() => {
  const boxes = [...document.querySelectorAll('tbody .el-checkbox__original, tbody input[type=checkbox]')].slice(0, 2)
  boxes.forEach((b) => { if (!b.checked) b.click() })
})
await page.waitForTimeout(2500)

const probe = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  // 任何元素,文本恰为「生单」
  const hits = [...document.querySelectorAll('*')].filter((el) => el.children.length === 0 && norm(el.textContent) === '生单')
  return {
    hits: hits.map((el) => ({
      tag: el.tagName, cls: el.className, parentCls: el.parentElement?.className,
      html: (el.parentElement?.outerHTML || '').slice(0, 200),
    })),
  }
})
log('生单 元素:', JSON.stringify(probe, null, 2))

// 点它所在的父级(下拉触发器)
const clicked = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  if (!el) return false
  const target = el.closest('.el-dropdown') || el.parentElement
  target.click()
  return true
})
log('clicked 生单 =', clicked)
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
await page.waitForTimeout(5000)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const t = dialogs.find((d) => (d.textContent || '').includes('金蝶未入库')) || dialogs[dialogs.length - 1]
  if (!t) return { dialog: false, visibleDialogs: dialogs.length }
  const heads = [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const retIdx = heads.findIndex((h) => h.includes('已退回'))
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 8).map((tr) => {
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
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-returned-col-20261208/round-05.png' })
await task.finish({ keep: [] })
