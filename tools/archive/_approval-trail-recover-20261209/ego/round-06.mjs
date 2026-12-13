const task = await taskSpace('yinjia-prod-approval-fix-20261209')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-12-0022', { timeout: 60000 })
await page.waitForTimeout(9000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const found = await page.evaluate(() => {
  const txt = (document.body.innerText || '').replace(/\s+/g, ' ')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.innerText || '').trim() === '审批情况')
  return { hasDoc: txt.includes('JYSJ-2026-12-0022'), btnFound: !!btn, head: txt.slice(0, 260) }
})
console.log(JSON.stringify(found, null, 2))

if (found.btnFound) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.innerText || '').trim() === '审批情况')
    btn.click()
  })
  await page.waitForTimeout(4000)
  console.log(JSON.stringify(await page.evaluate(() => {
    const dlgs = [...document.querySelectorAll('.el-dialog, .el-drawer')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 400))
    const errs = [...document.querySelectorAll('.el-message, .el-message-box')].map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 200))
    return { dialogs: dlgs, messages: errs }
  }), null, 2))
}
await page.screenshot({ path: 'C:/Users/vigna/ego/yinjia-prod-approval-fix-20261209/round-06.png' })
