// 生产验证:清缓存 → 目标单 → 分批送料弹窗:表头/格数是否一致、赠品列是否恢复成输入框
const task = await taskSpace('pi-shot-r60')
const page = task.page('p1')
const PO = 'YJ-20261123-05'
const DIR = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208'
const log = (...a) => console.log('[ego]', ...a)

try { await page.cdp('Network.enable', {}) } catch (e) {}
try { await page.cdp('Network.clearBrowserCache', {}) } catch (e) { log('clearCache skip:', e.message) }

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(500)
await page.goto(`http://36.140.66.163:8090/?cb=${Date.now()}#/panelx/list/PU_ORDER`, { timeout: 45000 })
await page.waitForTimeout(18000)

const entry = await page.evaluate(() => [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')))
log('实际加载入口:', JSON.stringify(entry))

await page.evaluate(() => document.querySelector('.toolbar-query-btn')?.click())
await page.waitForTimeout(3500)
await page.evaluate((po) => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const all = [...dlg.querySelectorAll('*')]
  const li = all.findIndex((e) => e.children.length === 0 && (e.textContent || '').replace(/\s+/g, '').trim() === '单据编号')
  let input = null
  for (let i = li + 1; i < all.length; i++) if (all[i].tagName === 'INPUT') { input = all[i]; break }
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  set.call(input, po)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}, PO)
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const norm = (s) => (s || '').replace(/\s+/g, '')
  ;[...dlg.querySelectorAll('button')].find((b) => norm(b.textContent) === '查询')?.click()
})
await page.waitForTimeout(9000)

const idx = await page.evaluate((po) => [...document.querySelectorAll('tbody tr')]
  .findIndex((tr) => [...tr.querySelectorAll('td')].some((td) => (td.textContent || '').trim() === po)), PO)
log('idx =', idx)
if (idx < 0) { log('未找到目标单'); await task.finish({ keep: [] }); process.exit(0) }

await page.evaluate((i) => {
  const tr = document.querySelectorAll('tbody tr')[i]
  const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (!inp || !inp.checked) tr.querySelector('.el-checkbox__inner')?.click()
}, idx)
await page.waitForTimeout(2000)
const sel = `tbody tr:nth-of-type(${idx + 1}) td:nth-of-type(2)`
try { await page.click(sel, { timeout: 7000 }) } catch (e) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s)
    const r = el.getBoundingClientRect()
    return { x: r.left + 60, y: r.top + r.height / 2 }
  }, sel)
  await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
}
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(13000)

const r = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  const t = dlg?.querySelector('.el-table')
  if (!t) return { none: true }
  const ths = [...t.querySelectorAll('thead tr:first-child th')]
  const rows = [...t.querySelectorAll('tbody tr')]
  const tr = rows.find((x) => (x.textContent || '').includes('YJ-YCYX-056'))
  const cells = tr ? [...tr.querySelectorAll('td')].map((td, i) => `${i}:${(td.textContent || '').replace(/\s+/g, '').trim() || '空'}`) : []
  // 赠品数量格子里是否真的是 el-input-number
  const giftCell = tr ? [...tr.querySelectorAll('td')].find((td) => td.querySelector('.el-input-number')) : null
  return {
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    th: ths.length,
    thTail: ths.slice(-3).map((x) => (x.textContent || '').replace(/\s+/g, '').trim()),
    rowCount: rows.length,
    tdPerRow: rows.map((x) => x.querySelectorAll('td').length),
    cells,
    giftCellHasInput: !!giftCell,
    stateTail: tr ? [...tr.querySelectorAll('td')].slice(-2).map((x) => (x.textContent || '').replace(/\s+/g, '').trim() || '空') : [],
  }
})
console.log(JSON.stringify(r, null, 2))
log('★ 表头 == 每行格数 :', r.rowCount > 0 && r.tdPerRow.every((n) => n === r.th))
log('★ 赠品数量格子里是数字输入框 :', r.giftCellHasInput)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(700)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: DIR + '/round-60-fixed.png' })
await task.finish({ keep: [] })
