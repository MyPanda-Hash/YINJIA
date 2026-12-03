const task = await taskSpace('wol-dayplan-lock-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/prod/plan/workOrderList', { timeout: 40000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('th')]
  const idx = ths.findIndex((t) => (t.innerText || '').replace(/\s+/g, '').replace(/-/g, '').includes('1120'))
  const tr = [...document.querySelectorAll('tr')].find((x) => (x.innerText || '').includes('GD-2026-11-0010') && x.children.length > idx)
  const el = tr && idx >= 0 ? tr.children[idx].querySelector('.dp-plan, .dp-out-fill') : null
  return {
    hash: location.hash,
    factory: (document.body.innerText || '').slice(0, 40),
    count: (document.querySelector('.wol-count') || {}).textContent,
    idx,
    cellText: el ? el.textContent.trim() : null,
    cellClass: el ? el.className : null,
    lockedCells: document.querySelectorAll('.dp-plan.locked').length,
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-dayplan-lock-20261203/round-07-8090.png', fullPage: false })
console.log('screenshot saved')
await task.finish({ keep: [] })
