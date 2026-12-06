// v24:纸面「生单 ▾」是 hover 下拉 —— 触发 hover 再点菜单项
const task = await taskSpace('pi-shot-r35')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'
const DIR = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208'

await page.goto(`http://36.140.66.163:8090/#/panelx/form/PU_ORDER?code=${encodeURIComponent(PO)}`, { timeout: 45000 })
await page.waitForTimeout(16000)

// 找「生单」所在的工具栏容器,派发 hover 事件
const info = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  if (!el) return { ok: false }
  const wrap = el.closest('.el-dropdown') || el.parentElement
  const r = wrap.getBoundingClientRect()
  for (const t of ['mouseenter', 'mouseover', 'mousemove']) {
    wrap.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }))
  }
  return { ok: true, x: r.left + r.width / 2, y: r.top + r.height / 2 }
})
log('hover 生单:', JSON.stringify(info))

// 真实鼠标移动到该位置
if (info.ok) {
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x, y: info.y })
  await page.waitForTimeout(1500)
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.x + 2, y: info.y + 2 })
}
await page.waitForTimeout(2500)

const menu = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item, .el-popper li')]
  .filter((e) => e.offsetParent !== null)
  .map((e) => (e.textContent || '').replace(/\s+/g, '').trim()))
log('menu:', JSON.stringify(menu))

const picked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-dropdown-menu__item, .el-popper li')].filter((e) => e.offsetParent !== null)
  const hit = items.find((e) => /^(生单|分批送料)$/.test((e.textContent || '').replace(/\s+/g, '').trim()))
  if (!hit) return false
  hit.click()
  return true
})
log('pick:', picked)
await page.waitForTimeout(14000)

const dump = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  if (!t) return { dialog: false }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(800)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: DIR + (dump?.dialog ? '/round-35-dialog.png' : '/round-35-form.png') })
await task.finish({ keep: [] })
