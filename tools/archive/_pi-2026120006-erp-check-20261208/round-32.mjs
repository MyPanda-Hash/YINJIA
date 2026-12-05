// v21:用查询面板的日期范围(起/止)过滤到 11 月 → 找到目标单 → 开弹窗截图
const task = await taskSpace('pi-shot-r32')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'
const SHOT = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-32.png'

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(14000)

// 打开查询
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const b = [...document.querySelectorAll('button, span, .el-button')].find((x) => norm(x.textContent) === '查询' && x.offsetParent !== null)
  b?.click()
})
await page.waitForTimeout(3500)

// 填日期范围
const filled = await page.evaluate(() => {
  const set = (el, v) => {
    if (!el) return false
    const d = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')
    d.set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new Event('blur', { bubbles: true }))
    return true
  }
  const ins = [...document.querySelectorAll('input')].filter((i) => i.offsetParent !== null)
  const start = ins.find((i) => (i.placeholder || '').includes('起'))
  const end = ins.find((i) => (i.placeholder || '').includes('止'))
  return { start: set(start, '2026-11-20'), end: set(end, '2026-11-30'),
    phStart: start?.placeholder || '', phEnd: end?.placeholder || '' }
})
log('date range:', JSON.stringify(filled))
await page.waitForTimeout(1500)

// 应用
const applied = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const cands = [...document.querySelectorAll('button, .el-button')].filter((b) => b.offsetParent !== null)
  const b = cands.find((x) => ['查询', '确定'].includes(norm(x.textContent)))
  if (!b) return false
  b.click()
  return true
})
log('apply:', applied)
await page.waitForTimeout(10000)

const st = await page.evaluate(() => {
  const trs = [...document.querySelectorAll('tbody tr')]
  const nos = trs.map((tr) => ((tr.textContent || '').match(/YJ-\d{8}-\d+/) || [])[0]).filter(Boolean)
  return { rows: trs.length, first: nos[0] || '', last: nos[nos.length - 1] || '' }
})
log('list after date filter:', JSON.stringify(st))

const idx = await page.evaluate((po) => [...document.querySelectorAll('tbody tr')]
  .findIndex((tr) => [...tr.querySelectorAll('td')].some((td) => (td.textContent || '').trim() === po)), PO)
log('idx =', idx)

if (idx < 0) {
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-32-nolist.png' })
  await task.finish({ keep: [] })
  process.exit(0)
}

await page.evaluate((i) => {
  const tr = document.querySelectorAll('tbody tr')[i]
  for (const other of document.querySelectorAll('tbody tr')) {
    const ip = other.querySelector('.el-checkbox__original, input[type=checkbox]')
    if (other !== tr && ip && ip.checked) other.querySelector('.el-checkbox__inner')?.click()
  }
  const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (!inp || !inp.checked) tr.querySelector('.el-checkbox__inner')?.click()
}, idx)
await page.waitForTimeout(2500)

const checked = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
  .filter((tr) => {
    const i = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    return i && i.checked
  }).map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)))
log('checked:', JSON.stringify(checked))

const sel2 = `tbody tr:nth-of-type(${idx + 1}) td:nth-of-type(2)`
try { await page.click(sel2, { timeout: 8000 }) } catch (e) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + Math.min(60, r.width / 2), y: r.top + r.height / 2 }
  }, sel2)
  if (box) {
    await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
  }
}
await page.waitForTimeout(2000)
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(13000)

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
  await page.waitForTimeout(700)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: SHOT })
await task.finish({ keep: [] })
