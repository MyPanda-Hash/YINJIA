const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
const clicked = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('td, .el-table__cell, tr')]
  const tr = [...document.querySelectorAll('tr')].find((r) => (r.innerText || '').includes('BHC-2026-09-0001'))
  if (!tr) return 'no row'
  const target = tr.querySelector('td')
  target && target.click()
  return 'clicked ' + tr.innerText.replace(/\s+/g, ' ').slice(0, 80)
})
console.log(clicked)
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => {
  const secs = [...document.querySelectorAll('.q-section')].map((s) => (s.innerText || '').replace(/\s+/g, ' ').trim())
  const ta = [...document.querySelectorAll('.q-section textarea')].map((t) => ({
    cls: t.className, ph: t.placeholder, value: t.value, disabled: t.disabled, readOnly: t.readOnly,
    rect: (() => { const r = t.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] })(),
  }))
  return { hash: location.hash, title: document.title, secs, ta, body: (document.body.innerText || '').slice(0, 300) }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-02.png' })
