// v23:纸面 /panelx/form/PU_ORDER?code=... → 点「生单」→ 截分批送料弹窗(不点确定)
const task = await taskSpace('pi-shot-r34')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'
const DIR = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208'

await page.goto(`http://36.140.66.163:8090/#/panelx/form/PU_ORDER?code=${encodeURIComponent(PO)}`, { timeout: 45000 })
await page.waitForTimeout(16000)

const clicked = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const cands = [...document.querySelectorAll('.act-name, button, span')]
    .filter((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  if (!cands.length) return { ok: false, n: 0 }
  const el = cands[0]
  ;(el.closest('.el-dropdown') || el.parentElement).click()
  return { ok: true, n: cands.length }
})
log('click 生单:', JSON.stringify(clicked))
await page.waitForTimeout(4000)

// 若出现下拉,点其中「生单」
const menu = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-dropdown-menu__item')].filter((e) => e.offsetParent !== null)
  const names = items.map((e) => (e.textContent || '').replace(/\s+/g, '').trim())
  const hit = items.find((e) => ['生单', '分批送料'].includes((e.textContent || '').replace(/\s+/g, '').trim()))
  if (hit) hit.click()
  return names
})
log('menu:', JSON.stringify(menu))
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
log('title matches =', String(dump?.title || '').includes(PO))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(800)
} catch (e) { console.log('restore skip: ' + e.message) }
if (dump?.dialog) await page.screenshot({ path: DIR + '/round-34-dialog.png' })
else await page.screenshot({ path: DIR + '/round-34-form.png' })
await task.finish({ keep: [] })
