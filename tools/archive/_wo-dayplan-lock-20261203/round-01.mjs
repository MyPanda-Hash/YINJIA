const task = await taskSpace('wol-dayplan-lock-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/prod/plan/workOrderBoard', { timeout: 30000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('th')].map((t) => (t.innerText || '').replace(/\s+/g, ' ').trim())
  const rows = [...document.querySelectorAll('tr')].filter((r) => (r.innerText || '').includes('GD-'))
  const lines = [...document.querySelectorAll('.wb-line, .wb-line-item, [class*="line"]')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter((s) => s && s.length < 30 && s.includes('车间') || s.includes('机')).slice(0, 20)
  return {
    hash: location.hash,
    factory: (document.body.innerText || '').slice(0, 80),
    ths: ths.slice(0, 40),
    rowCount: rows.length,
    firstRows: rows.slice(0, 3).map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160)),
    lineTexts: lines,
    bodyHead: (document.body.innerText || '').slice(0, 300),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-dayplan-lock-20261203/round-01-board.png', fullPage: false })
console.log('screenshot saved')
await task.finish({ keep: [] })
