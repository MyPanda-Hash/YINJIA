// round-35: 重新提交+审批（弃审后重审，按设计生成新的入库单）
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

async function clickSide(name) {
  await page.evaluate((n) => {
    const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === n)
    if (b) b.click()
  }, name)
  await page.waitForTimeout(1800)
}
async function clickDialogButton(rx) {
  const r = await page.evaluate((pattern) => {
    const d = [...document.querySelectorAll('.el-dialog, .el-message-box')].find((x) => x.offsetParent !== null)
    if (!d) return 'no-dialog'
    const re = new RegExp(pattern)
    const b = [...d.querySelectorAll('button')].find((x) => re.test((x.textContent || '').trim()) && !/取消/.test((x.textContent || '').trim()))
    if (b) { b.click(); return (b.textContent || '').trim() }
    return [...d.querySelectorAll('button')].map((x) => (x.textContent || '').trim())
  }, rx)
  await page.waitForTimeout(4000)
  return r
}

await clickSide('提交审批')
out({ submitConfirm: await clickDialogButton('^确认提交审批') })
out({ status1: await page.evaluate(() => (document.querySelector('.doc-status')?.innerText || '').trim()) })

await clickSide('审批通过')
out({ approveConfirm: await clickDialogButton('^确认审批通过') })
const st = await page.evaluate(() => ({ status: (document.querySelector('.doc-status')?.innerText || '').trim(), bodyTail: (document.body.innerText || '').slice(-260) }))
out({ after: st })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-35-reapproved.png', fullPage: false })
task.finish({ keep: [] })
