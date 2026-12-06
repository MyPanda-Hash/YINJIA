// v19:正式库会话(不清 storage)→ 找 1123 的订单 → 打开分批送料弹窗截图
const task = await taskSpace('pi-shot-r30')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'
const SHOT = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-30.png'

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(15000)

const scan = await page.evaluate(() => {
  const trs = [...document.querySelectorAll('tbody tr')]
  // Element Plus 固定列会让同一行业渲染两次 ⇒ 只取第一段文本
  const uniq = []
  const seen = new Set()
  for (const tr of trs) {
    const t = (tr.querySelector('td')?.textContent || tr.textContent || '').replace(/\s+/g, ' ').trim()
    const no = (t.match(/YJ-\d{8}-\d+/) || [])[0]
    if (no && !seen.has(no)) { seen.add(no); uniq.push({ no, t: t.slice(0, 40) }) }
  }
  return {
    totalTr: trs.length,
    docs: uniq.length,
    has1123: uniq.filter((d) => d.no.includes('20261123')).map((d) => d.no),
    first: uniq.slice(0, 3).map((d) => d.no),
    last: uniq.slice(-3).map((d) => d.no),
  }
})
log('scan:', JSON.stringify(scan))

// 用 Element Plus 的行定位:找 td 里文本等于目标单号的那一行
const targetIdx = await page.evaluate((po) => {
  const trs = [...document.querySelectorAll('tbody tr')]
  return trs.findIndex((tr) => [...tr.querySelectorAll('td')].some((td) => (td.textContent || '').trim() === po))
}, PO)
log('targetIdx =', targetIdx)

if (targetIdx < 0) {
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-30-nolist.png' })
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
}, targetIdx)
await page.waitForTimeout(2500)

const checked = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
  .filter((tr) => {
    const i = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    return i && i.checked
  }).map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)))
log('checked:', JSON.stringify(checked))

const sel2 = `tbody tr:nth-of-type(${targetIdx + 1}) td:nth-of-type(2)`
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
