// round-50: 直接打开不合格品处理单（自制物料）BHZ-2026-12-0003 并截图
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
const dir = 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/steps'

await page.goto('http://localhost:5173/#/panelx/list/QC_BHZ?docNo=BHZ-2026-12-0003', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

out({
  st: await page.evaluate(() => {
    const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    return {
      hash: location.hash,
      status: (document.querySelector('.doc-status')?.innerText || '').trim(),
      body: (document.body.innerText || '').slice(0, 700),
      tables: [...document.querySelectorAll('table')].slice(0, 2).map((tb) => tb.className),
    }
  }),
})
await page.screenshot({ path: dir + '/step-22-nonconforming-doc.png', fullPage: false })
task.finish({ keep: [] })
