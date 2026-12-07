// round-48: 提交+审批（让步接收：结论不合格但合格>0 ⇒ 两张单都出）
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

const clickSide = (n) => page.evaluate((name) => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === name)
  if (b) b.click()
}, n)

await clickSide('提交审批')
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-message-box, .el-dialog')].find((x) => x.offsetParent !== null)
  const b = d && [...d.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '确认提交审批')
  if (b) b.click()
})
await page.waitForTimeout(3200)
out({ s1: await page.evaluate(() => (document.querySelector('.doc-status')?.innerText || '').trim()) })

await clickSide('审批通过')
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-message-box, .el-dialog')].find((x) => x.offsetParent !== null)
  const b = d && [...d.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '确认审批通过')
  if (b) b.click()
})
await page.waitForTimeout(5000)

const st = await page.evaluate(() => ({
  status: (document.querySelector('.doc-status')?.innerText || '').trim(),
  bodyHead: (document.body.innerText || '').slice(0, 200),
  bodyTail: (document.body.innerText || '').slice(-240),
  links: [...document.querySelectorAll('.qc-rec-sheet *')].filter((x) => /⧉\s*(入库单号|不合格品处理单)/.test((x.textContent || '').trim())).map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()),
}))
out({ after: st })
await page.screenshot({ path: dir + '/step-20-record-both-links.png', fullPage: false })
task.finish({ keep: [] })
