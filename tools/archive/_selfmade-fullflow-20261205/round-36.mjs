// round-36: 终态复核（入库单号链接 → FI 单；目录空态；明细表两行）
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const st = await page.evaluate(() => ({ bodyTail: (document.body.innerText || '').slice(-300) }))
out({ record: st })

const clicked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.qc-rec-sheet *')].find((x) => /^⧉ ?入库单号 /.test((x.textContent || '').trim()))
  if (el) { el.click(); return true }
  return [...document.querySelectorAll('.qc-rec-sheet *')].filter((x) => (x.textContent || '').includes('入库单号')).slice(0, 4).map((x) => (x.textContent || '').trim())
})
await page.waitForTimeout(3500)
out({ clicked, hash: await page.evaluate(() => location.hash), bodyHead: await page.evaluate(() => (document.body.innerText || '').slice(0, 260)) })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-36-fi-link.png', fullPage: false })

// 目录空态
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4000)
out({ catalog: await page.evaluate(() => [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim())) })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-36-catalog-empty.png', fullPage: false })
task.finish({ keep: [] })
