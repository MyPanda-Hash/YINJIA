// round-49: 打开两张下游单并截图（入库单 FI / 不合格品处理单 BHZ）
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
const dir = 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/steps'

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0003', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// ① 入库单
const c1 = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.qc-rec-sheet *')].find((x) => /^⧉ ?入库单号 /.test((x.textContent || '').trim()))
  if (el) { el.click(); return true }
  return false
})
await page.waitForTimeout(4000)
out({ clickInbound: c1, hash: await page.evaluate(() => location.hash) })
await page.screenshot({ path: dir + '/step-21-inbound-doc.png', fullPage: false })

// ② 回记录，开不合格品处理单
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0003', { timeout: 60000 })
await page.waitForTimeout(4000)
const c2 = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.qc-rec-sheet *')].find((x) => /不合格品处理单 BHZ-/.test((x.textContent || '').trim()))
  if (el) { el.click(); return true }
  return false
})
await page.waitForTimeout(4000)
out({ clickNg: c2, hash: await page.evaluate(() => location.hash) })
out({ ngBodyHead: await page.evaluate(() => (document.body.innerText || '').slice(0, 260)) })
await page.screenshot({ path: dir + '/step-22-nonconforming-doc.png', fullPage: false })
task.finish({ keep: [] })
