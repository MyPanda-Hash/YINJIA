// v16:登录后打开 PO 列表,必要时点「查询/全部」触发加载,再加长等待
const task = await taskSpace('pi-shot-r27')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'
const SHOT = 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-27.png'

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(20000)
log('A:', JSON.stringify(await page.evaluate(() => ({ hash: location.hash, rows: document.querySelectorAll('tbody tr').length }))))

// 点「全部」或「查询」促发加载
for (const name of ['全部', '查询']) {
  const clicked = await page.evaluate((n) => {
    const norm = (s) => (s || '').replace(/\s+/g, '')
    const b = [...document.querySelectorAll('button, .el-radio-button, .el-tabs__item, span')]
      .find((x) => norm(x.textContent) === n && x.offsetParent !== null)
    if (!b) return false
    b.click()
    return true
  }, name)
  log(`click ${name}:`, clicked)
  await page.waitForTimeout(8000)
}

const st = await page.evaluate(() => ({
  hash: location.hash,
  rows: document.querySelectorAll('tbody tr').length,
  first: [...document.querySelectorAll('tbody tr')].slice(0, 3)
    .map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50)),
  pager: (document.querySelector('.el-pagination')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
}))
log('list:', JSON.stringify(st))

let idx = -1
for (let p = 1; p <= 12; p++) {
  idx = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
    .findIndex((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
  if (idx >= 0) { log('found page', p, 'row', idx); break }
  const next = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn-next')].find((x) => !x.disabled)
    if (!b) return false
    b.click()
    return true
  })
  if (!next) { log('no next at', p); break }
  await page.waitForTimeout(4500)
}

if (idx < 0) {
  log('row not found')
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-27-nolist.png' })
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
