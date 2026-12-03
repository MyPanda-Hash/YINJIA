// round-13: 列表里点开 TCI-2026-12-0001(找对行元素) → 提交审批
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN', { timeout: 40000 })
await sleep(9000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(400)
} catch (e) { console.log('restore skip: ' + e.message) }

console.log('ROWS:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const hit = [...document.querySelectorAll('*')].filter((e) => txt(e) === 'TCI-2026-12-0001')
  return {
    matches: hit.map((e) => ({ tag: e.tagName, cls: String(e.className).slice(0, 60), parentCls: String(e.parentElement && e.parentElement.className).slice(0, 60), gpCls: String(e.parentElement && e.parentElement.parentElement && e.parentElement.parentElement.className).slice(0, 60) })),
    listCls: [...new Set([...document.querySelectorAll('[class*="row"]')].map((e) => String(e.className).slice(0, 50)))].slice(0, 12),
    body: txt(document.body).slice(0, 300),
  }
}, null), null, 1))

const clicked = await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const hit = [...document.querySelectorAll('*')].filter((e) => txt(e) === 'TCI-2026-12-0001')
  const el = hit[hit.length - 1]
  if (!el) return 'not found'
  for (const t of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, detail: 1 }))
  return 'clicked ' + el.tagName + '.' + el.className
})
console.log('ROW CLICK:', clicked)
await sleep(6000)
console.log('AFTER OPEN:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const sheet = document.querySelector('.approval-sheet')
  return {
    sheetHead: sheet ? txt(sheet).slice(0, 80) : '',
    sideBtns: [...document.querySelectorAll('.as-side-btn')].map(txt),
    signRow: txt(document.querySelector('.q-signrow')),
    applicant: txt(document.querySelector('.q-signline')),
    ratio: txt([...document.querySelectorAll('.q-pair')].find((p) => txt(p.querySelector('.q-label')) === '不合格品比例')),
  }
})))
await page.screenshot({ path: shot('round-13-open-draft.png') })
console.log('DONE')
