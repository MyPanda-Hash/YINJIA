// 生产服务器截图 v5:先点中目标行(设 current-row)再点工具栏「生单」
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(800)
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(9000)

let found = false
for (let p = 1; p <= 8 && !found; p++) {
  found = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].some((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
  if (found) { log(`目标在第 ${p} 页`); break }
  const next = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn-next')].find((x) => !x.disabled)
    if (!b) return false
    b.click(); return true
  })
  if (!next) break
  await page.waitForTimeout(3500)
}
log('找到目标行 =', found)

// 点中该行(让 current-row 变成它)
const clickedRow = await page.evaluate(() => {
  const hit = [...document.querySelectorAll('tbody tr')].find((tr) => (tr.textContent || '').includes('YJ-20261123-05'))
  if (!hit) return { ok: false }
  const td = hit.querySelector('td:nth-child(3)') || hit.querySelector('td')
  if (!td) return { ok: false }
  for (const t of ['mousedown', 'mouseup', 'click']) td.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }))
  return { ok: true }
})
log('点中行:', JSON.stringify(clickedRow))
await page.waitForTimeout(2500)

const cur = await page.evaluate(() => {
  const r = document.querySelector('tbody tr.current-row')
  return r ? (r.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) : '(无 current-row)'
})
log('current-row =', cur)

// 工具栏「生单」(限定在工具栏容器内,避免命中行内文字)
const fired = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const tb = document.querySelector('.tb-main') || document.querySelector('.pl-toolbar') || document
  const cands = [...tb.querySelectorAll('*')].filter((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  if (!cands.length) return { ok: false, where: 'toolbar 未找到生单' }
  const span = cands[0]
  ;(span.closest('.el-dropdown') || span.parentElement).click()
  return { ok: true, cls: span.className }
})
log('点生单:', JSON.stringify(fired))
await page.waitForTimeout(5000)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  if (!dialogs.length) return { dialog: false, n: 0 }
  const t = dialogs[dialogs.length - 1]
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 6).map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, n: dialogs.length, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-14.png' })
await task.finish({ keep: [] })
