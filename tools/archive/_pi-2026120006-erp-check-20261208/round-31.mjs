// v20:点「全部」并逐页扫描,找到 YJ-20261123-05 后打开弹窗截图
const task = await taskSpace('pi-shot-r31')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'
const SHOT = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-31.png'

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(15000)

// 切到「全部」
const tab = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const b = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && norm(x.textContent) === '全部' && x.offsetParent !== null)
  if (!b) return false
  b.click()
  return true
})
log('click 全部:', tab)
await page.waitForTimeout(8000)

let idx = -1, pages = 0
for (let p = 1; p <= 12; p++) {
  pages = p
  idx = await page.evaluate((po) => [...document.querySelectorAll('tbody tr')]
    .findIndex((tr) => [...tr.querySelectorAll('td')].some((td) => (td.textContent || '').trim() === po)), PO)
  if (idx >= 0) { log('found at page', p, 'row', idx); break }
  const info = await page.evaluate(() => {
    const trs = [...document.querySelectorAll('tbody tr')]
    const nos = trs.map((tr) => ((tr.textContent || '').match(/YJ-\d{8}-\d+/) || [])[0]).filter(Boolean)
    const next = [...document.querySelectorAll('.btn-next, button.btn-next')][0]
    return { rows: trs.length, first: nos[0] || '', last: nos[nos.length - 1] || '', nextExists: !!next, nextDisabled: next ? !!next.disabled : null }
  })
  log('page', p, JSON.stringify(info))
  const moved = await page.evaluate(() => {
    const next = [...document.querySelectorAll('.btn-next, button.btn-next')].find((b) => !b.disabled)
    if (!next) return false
    next.click()
    return true
  })
  if (!moved) { log('no next'); break }
  await page.waitForTimeout(5000)
}

if (idx < 0) {
  log('not found after', pages, 'pages')
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-31-nolist.png' })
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
