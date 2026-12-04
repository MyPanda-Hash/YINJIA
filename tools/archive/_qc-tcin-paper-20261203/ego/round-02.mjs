// round-02: 读当前登录态(谁/哪个账套) → 打开 不合格品处理单(来料) 列表并打开一张单
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`

await page.goto('http://localhost:5173/#/dashboard', { timeout: 40000 })
await page.waitForTimeout(3000)
console.log('SESSION:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const ls = {}
  try { for (const k of Object.keys(localStorage)) if (/factory|db|token|user/i.test(k)) ls[k] = String(localStorage.getItem(k)).slice(0, 120) } catch (e) {}
  return { hash: location.hash, header: txt(document.querySelector('header, .app-header, .topbar')).slice(0, 200), ls }
})))

console.log('API whoami:', JSON.stringify(await page.evaluate(async () => {
  try {
    const r = await fetch('/api/auth/me', { headers: { 'Accept': 'application/json' } })
    return { status: r.status, body: (await r.text()).slice(0, 300) }
  } catch (e) { return { err: String(e) } }
})))

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN', { timeout: 40000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

console.log('LIST:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    hash: location.hash,
    title: txt(document.querySelector('.page-title, .pl-title, .module-title')),
    rows: [...document.querySelectorAll('.el-table__row')].slice(0, 5).map((r) => txt(r).slice(0, 160)),
    empty: txt(document.querySelector('.el-table__empty-text')),
  }
})))
await page.screenshot({ path: shot('round-01-list.png') })

console.log('ROW OPEN:', JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row')]
  const row = rows.find((x) => (x.innerText || '').includes('TCI-2026-11-0006')) || rows[0]
  if (!row) return 'no row'
  const cell = row.querySelector('td')
  for (const t of ['mousedown', 'mouseup', 'click']) cell.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, detail: 1 }))
  return (row.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120)
})))
await page.waitForTimeout(6000)

console.log('SHEET:', JSON.stringify(await page.evaluate(() => {
  const sheet = document.querySelector('.approval-sheet')
  if (!sheet) return { err: 'no sheet', body: document.body.innerText.slice(0, 300) }
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  return {
    labels: [...sheet.querySelectorAll('.q-label, .q-dept-name, .q-section-title, .q-signitem-label')].map(txt),
    links: [...sheet.querySelectorAll('.q-doclink')].map((e) => ({ text: txt(e), parent: e.parentElement.className })),
    qvalues: [...sheet.querySelectorAll('.q-value')].map((e) => txt(e).slice(0, 90)),
    autoVals: [...sheet.querySelectorAll('.q-auto-val')].map(txt),
    inputs: [...sheet.querySelectorAll('input, textarea')].map((e) => ({ v: e.value, ph: e.placeholder, ro: e.readOnly || e.disabled })).filter((x) => x.v || x.ph),
  }
})))
await page.screenshot({ path: shot('round-02-sheet-ro.png') })
console.log('DONE')
