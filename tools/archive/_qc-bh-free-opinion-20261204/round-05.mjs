const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { console.log('bounds skip: ' + e.message) }
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('tr')].find((r) => (r.innerText || '').includes('BHC-2026-09-0001'))
  const td = tr && tr.querySelector('td')
  td && td.click()
})
await page.waitForTimeout(5000)

const before = await page.evaluate(() => {
  const sec = [...document.querySelectorAll('.q-section')].find((s) => (s.innerText || '').includes('四．不合格品处理意见'))
  if (!sec) return { err: 'section not found' }
  const fn = sec.querySelector('.q-free-note')
  const ta = fn ? fn.querySelector('textarea') : null
  const secRect = sec.getBoundingClientRect()
  const fnRect = fn ? fn.getBoundingClientRect() : null
  return {
    sectionText: (sec.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    hasFreeNote: !!fn,
    label: fn ? (fn.querySelector('.q-free-note-label') || {}).textContent : null,
    placeholder: ta ? ta.placeholder : null,
    maxlength: ta ? ta.maxLength : null,
    rows: ta ? ta.rows : null,
    sec: [Math.round(secRect.x), Math.round(secRect.width), Math.round(secRect.height)],
    fn: fnRect ? [Math.round(fnRect.x), Math.round(fnRect.width), Math.round(fnRect.height)] : null,
    ta: ta ? (() => { const r = ta.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.width), Math.round(r.height)] })() : null,
    order: [...sec.querySelectorAll('.q-checks, .q-checks-note, .q-free-note, .q-signline')].map((e) => e.className),
  }
})
console.log('before ' + JSON.stringify(before, null, 2))

await page.click('.q-free-note textarea', { label: '点击其他意见' })
await page.keyboard.type('经挑选后由组装线继续使用；下批来料加强尺寸抽检。', { delay: 10 })
await page.waitForTimeout(400)
const typed = await page.evaluate(() => {
  const ta = document.querySelector('.q-free-note textarea')
  return ta ? ta.value : null
})
console.log('typed ' + JSON.stringify(typed))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-05-typed.png' })
