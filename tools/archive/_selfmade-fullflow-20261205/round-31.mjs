// round-31: 提交审批 → 审批通过 → 抓状态/入库单号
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

// 提交审批
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '提交审批')
  if (b) b.click()
})
await page.waitForTimeout(3500)
out({
  afterSubmit: await page.evaluate(() => {
    const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    return {
      status: (document.querySelector('.doc-status, .t-status, .as-side-status')?.innerText || '').trim(),
      toasts: [...document.querySelectorAll('.el-message')].map(t),
      dialogs: [...document.querySelectorAll('.el-message-box, .el-dialog')].map(t).slice(0, 3),
      side: [...document.querySelectorAll('.as-side-btn')].map(t),
      bodyTail: (document.body.innerText || '').slice(-260),
    }
  }),
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-31-submitted.png', fullPage: false })

// 审批通过（可能带确认框）
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '审批通过')
  if (b) b.click()
})
await page.waitForTimeout(2500)
let dlg = await page.evaluate(() => [...document.querySelectorAll('.el-dialog, .el-message-box')].filter((d) => d.offsetParent !== null).map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 300)))
out({ approveDialog: dlg })
if (dlg.length) {
  const clicked = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-dialog, .el-message-box')].find((x) => x.offsetParent !== null)
    const b = [...d.querySelectorAll('button')].find((x) => /确认|确定|通过/.test((x.textContent || '').trim()) && !/取消/.test((x.textContent || '').trim()))
    if (b) { b.click(); return (b.textContent || '').trim() }
    return ''
  })
  out({ clicked })
  await page.waitForTimeout(4500)
}

const st = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    side: [...document.querySelectorAll('.as-side-btn')].map(t),
    docChip: (document.querySelector('.doc-chip')?.innerText || '').trim(),
    statusText: (document.querySelector('.doc-status')?.innerText || '').trim(),
    titleLinks: (document.querySelector('.qr-title-links')?.innerText || '').replace(/\s+/g, ' ').trim(),
    selects: [...document.querySelectorAll('.qc-rec-sheet .el-select')].map(t),
    bodyTail: (document.body.innerText || '').slice(-320),
  }
})
out({ afterApprove: st })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-31-approved.png', fullPage: false })
task.finish({ keep: [] })
