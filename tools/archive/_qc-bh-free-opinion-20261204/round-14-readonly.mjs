const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
await page.reload()
await page.waitForTimeout(6000)
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('tr')].find((r) => (r.innerText || '').includes('BHC-2026-11-0001'))
  const td = tr && tr.querySelector('td')
  td && td.click()
})
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { console.log('bounds skip: ' + e.message) }
const ro = await page.evaluate(() => {
  const sec = [...document.querySelectorAll('.q-section')].find((s) => (s.innerText || '').includes('四．不合格品处理意见'))
  if (!sec) return { err: 'no section' }
  const fn = sec.querySelector('.q-free-note')
  const roSpan = fn ? fn.querySelector('.q-free-note-ro') : null
  return {
    secText: (sec.textContent || '').replace(/\s+/g, ' ').trim(),
    hasTextarea: !!sec.querySelector('textarea'),
    roText: roSpan ? (roSpan.innerText || '').trim() : null,
    roHtml: roSpan ? roSpan.outerHTML.replace(/ data-v-[a-z0-9]+=""/g, '').slice(0, 400) : null,
    rect: fn ? (() => { const r = fn.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] })() : null,
  }
})
console.log(JSON.stringify(ro, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-14-readonly-reload.png' })
