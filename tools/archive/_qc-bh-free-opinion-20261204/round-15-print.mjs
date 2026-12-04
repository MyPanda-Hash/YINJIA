const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
await page.reload()
await page.waitForTimeout(6000)
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('tr')].find((r) => (r.innerText || '').includes('BHC-2026-09-0001'))
  const td = tr && tr.querySelector('td')
  td && td.click()
})
await page.waitForTimeout(5000)
await page.evaluate(() => {
  const ta = document.querySelector('.q-free-note textarea')
  if (!ta) return
  const s = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  s.call(ta, '这是一段很长的其他意见，用来验证打印时文本域会按内容撑高而不是只印两行：'.repeat(6))
  ta.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(600)
const edit = await page.evaluate(() => {
  const ta = document.querySelector('.q-free-note textarea')
  const fn = document.querySelector('.q-free-note')
  const r = ta.getBoundingClientRect()
  const cs = getComputedStyle(ta)
  return {
    len: ta.value.length,
    taH: Math.round(r.height), taW: Math.round(r.width),
    scrollH: ta.scrollHeight,
    border: cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + cs.borderTopColor,
    bg: cs.backgroundColor,
    fnH: Math.round(fn.getBoundingClientRect().height),
  }
})
console.log('edit ' + JSON.stringify(edit))
await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'media', value: 'print' }] })
await page.waitForTimeout(600)
const pr = await page.evaluate(() => {
  const ta = document.querySelector('.q-free-note textarea')
  const fn = document.querySelector('.q-free-note')
  const sec = fn.closest('.q-section')
  const r = ta.getBoundingClientRect()
  return {
    taH: Math.round(r.height), taW: Math.round(r.width),
    scrollH: ta.scrollHeight,
    fs: getComputedStyle(ta).fieldSizing,
    sectionH: Math.round(sec.getBoundingClientRect().height),
    overflow: ta.scrollHeight > r.height + 2,
  }
})
console.log('print ' + JSON.stringify(pr))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-15-print-long.png' })
await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'media', value: 'screen' }] })
