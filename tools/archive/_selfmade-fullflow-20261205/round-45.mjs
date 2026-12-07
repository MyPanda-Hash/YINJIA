// round-45: 提交审批（弹窗截图）→ 审批中 → 审批通过（弹窗截图）→ 已审核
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

const clickSide = (name) => page.evaluate((n) => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === n)
  if (b) b.click()
}, name)

// ⑧ 提交审批弹窗
await clickSide('提交审批')
await page.waitForTimeout(1600)
await page.screenshot({ path: dir + '/step-08-submit-confirm.png', fullPage: false })
out({ submitDialog: await page.evaluate(() => [...document.querySelectorAll('.el-message-box, .el-dialog')].filter((d) => d.offsetParent !== null).map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 160))) })

// 确认 → 审批中
await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-message-box, .el-dialog')].find((x) => x.offsetParent !== null)
  const b = [...d.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '确认提交审批')
  if (b) b.click()
})
await page.waitForTimeout(3200)
await page.screenshot({ path: dir + '/step-09-approving.png', fullPage: false })
out({ status1: await page.evaluate(() => (document.querySelector('.doc-status')?.innerText || '').trim()) })

// ⑩ 审批通过弹窗
await clickSide('审批通过')
await page.waitForTimeout(1600)
await page.screenshot({ path: dir + '/step-10-approve-confirm.png', fullPage: false })
out({ approveDialog: await page.evaluate(() => [...document.querySelectorAll('.el-message-box, .el-dialog')].filter((d) => d.offsetParent !== null).map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 160))) })

// 确认 → 已审核
await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-message-box, .el-dialog')].find((x) => x.offsetParent !== null)
  const b = [...d.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '确认审批通过')
  if (b) b.click()
})
await page.waitForTimeout(4500)
await page.screenshot({ path: dir + '/step-11-approved.png', fullPage: false })
out({ after: await page.evaluate(() => ({
  status: (document.querySelector('.doc-status')?.innerText || '').trim(),
  bodyTail: (document.body.innerText || '').slice(-300),
})) })
task.finish({ keep: [] })
