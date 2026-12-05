// round-18: 真实打印介质下的纸面(Emulation.setEmulatedMedia=print)
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.waitForTimeout(900)
const st = await page.evaluate(() => {
  const sheet = document.querySelector('.catalog-sheet')
  const r = sheet ? sheet.getBoundingClientRect() : null
  return {
    visible: !!sheet && sheet.offsetWidth > 0,
    rect: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
    scrollOverflow: (() => { const s = document.querySelector('.cs-scroll'); return s ? s.scrollWidth - s.clientWidth : null })(),
    portalVisible: (() => {
      const p = document.querySelector('.portal')
      return p ? getComputedStyle(p).visibility : ''
    })(),
  }
})
out(st)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-18-print.png', fullPage: false })
await page.cdp('Emulation.setEmulatedMedia', { media: '' })
await page.evaluate(() => document.body.classList.remove('approval-printing'))
task.finish({ keep: [] })
