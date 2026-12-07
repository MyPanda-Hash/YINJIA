// round-32: 审批通过（自审）→ 抓状态 / 入库单号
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

out({ before: await page.evaluate(() => ({ status: (document.querySelector('.doc-status')?.innerText || '').trim(), side: [...document.querySelectorAll('.as-side-btn')].map((x) => (x.textContent || '').trim()) })) })

await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '审批通过')
  if (b) b.click()
})
await page.waitForTimeout(2500)
let dlg = await page.evaluate(() => [...document.querySelectorAll('.el-dialog, .el-message-box')].filter((d) => d.offsetParent !== null).map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 400)))
out({ dialog: dlg })
if (dlg.length) {
  const clicked = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-dialog, .el-message-box')].find((x) => x.offsetParent !== null)
    const b = [...d.querySelectorAll('button')].find((x) => /^(确认|确定|通过)/.test((x.textContent || '').trim()))
    if (b) { b.click(); return (b.textContent || '').trim() }
    return [...d.querySelectorAll('button')].map((x) => (x.textContent || '').trim())
  })
  out({ clicked })
  await page.waitForTimeout(5000)
}

const st = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    status: (document.querySelector('.doc-status')?.innerText || '').trim(),
    side: [...document.querySelectorAll('.as-side-btn')].map(t),
    links: [...document.querySelectorAll('.qr-title-links a, .qr-title-links span')].map(t),
    bodyTail: (document.body.innerText || '').slice(-360),
    toasts: [...document.querySelectorAll('.el-message')].map(t),
  }
})
out({ after: st })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-32-approved.png', fullPage: false })
task.finish({ keep: [] })
