const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.waitForTimeout(800)
const pr = await page.evaluate(() => {
  const ta = document.querySelector('.q-free-note textarea')
  if (!ta) return { err: 'no textarea (sheet may be read-only)' }
  const fn = ta.closest('.q-free-note')
  const sec = fn.closest('.q-section')
  const r = ta.getBoundingClientRect()
  const cs = getComputedStyle(ta)
  return {
    media: matchMedia('print').matches,
    len: ta.value.length,
    taH: Math.round(r.height), taW: Math.round(r.width), scrollH: ta.scrollHeight,
    fieldSizing: cs.fieldSizing || cs.getPropertyValue('field-sizing'),
    sectionH: Math.round(sec.getBoundingClientRect().height),
    overflow: ta.scrollHeight > r.height + 2,
    shellH: Math.round(document.querySelector('.approval-sheet').getBoundingClientRect().height),
  }
})
console.log(JSON.stringify(pr, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-16-print-media.png' })
await page.cdp('Emulation.setEmulatedMedia', { media: 'screen' })
