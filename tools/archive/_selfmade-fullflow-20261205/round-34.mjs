// round-34: 弃审联动（作废入库单草稿 + 清回填）→ 目录回弹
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

await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '弃审')
  if (b) b.click()
})
await page.waitForTimeout(2000)
const dlg1 = await page.evaluate(() => [...document.querySelectorAll('.el-dialog, .el-message-box')].filter((d) => d.offsetParent !== null).map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 400)))
out({ dialog: dlg1 })
if (dlg1.length) {
  const clicked = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-dialog, .el-message-box')].find((x) => x.offsetParent !== null)
    const b = [...d.querySelectorAll('button')].find((x) => /^(确认|确定)/.test((x.textContent || '').trim()))
    if (b) { b.click(); return (b.textContent || '').trim() }
    return [...d.querySelectorAll('button')].map((x) => (x.textContent || '').trim())
  })
  out({ clicked })
  await page.waitForTimeout(4000)
  const dlg2 = await page.evaluate(() => [...document.querySelectorAll('.el-dialog, .el-message-box')].filter((d) => d.offsetParent !== null).map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 400)))
  out({ dialog2: dlg2 })
  if (dlg2.length) {
    const clicked2 = await page.evaluate(() => {
      const d = [...document.querySelectorAll('.el-dialog, .el-message-box')].find((x) => x.offsetParent !== null)
      const b = [...d.querySelectorAll('button')].find((x) => /^(确认|确定|通过)/.test((x.textContent || '').trim()))
      if (b) { b.click(); return (b.textContent || '').trim() }
      return [...d.querySelectorAll('button')].map((x) => (x.textContent || '').trim())
    })
    out({ clicked2 })
    await page.waitForTimeout(4500)
  }
}

out({
  after: await page.evaluate(() => ({
    status: (document.querySelector('.doc-status')?.innerText || '').trim(),
    bodyTail: (document.body.innerText || '').slice(-280),
    side: [...document.querySelectorAll('.as-side-btn')].map((x) => (x.textContent || '').trim()),
  })),
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-34-unaudited.png', fullPage: false })

// 目录应重新出现该行
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4000)
out({
  catalog: await page.evaluate(() => [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim())),
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-34-catalog-back.png', fullPage: false })
task.finish({ keep: [] })
