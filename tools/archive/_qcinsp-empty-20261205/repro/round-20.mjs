const task = await taskSpace('repro-qcinsp-empty-20261205')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_RECV', { timeout: 45000 })
await page.waitForTimeout(7000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) {}
const info = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const t0 = document.querySelectorAll('table')[0]
  return {
    doc: (document.body.innerText.match(/单据：\s*([A-Za-z0-9\-]+)/) || [])[1] || '(无)',
    total: (document.body.innerText.match(/第 1\/(\d+) 张/) || [])[1] || '?',
    hasFixture: document.body.innerText.includes('SL-2026-99-0021'),
    firstRows: [...(t0 ? t0.querySelectorAll('tbody tr') : [])].slice(0, 4).map(txt),
    groups: [...document.querySelectorAll('.tb-group')].map((g) => txt(g.querySelector('.act-name') || g)),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-20-recv-panel.png' })
