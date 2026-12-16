const task = await useTaskSpace('qc-inspector-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0007', { timeout: 30000 })
await page.waitForTimeout(3000)
const readFoot = () => page.evaluate(() => ({
  hash: location.hash,
  foot: [...document.querySelectorAll('.qr-foot-table td.qr-value')].map((x) => x.textContent.trim()),
  status: (document.body.innerText.match(/草稿|审批中|待审批|已审核|已归档/g) || []).slice(0, 8),
  snippet: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 250),
}))
console.log('BEFORE', JSON.stringify(await readFoot()))
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.waitForTimeout(300)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-inspector-20261215/round-03-before.png' })
await page.click('loc=css:.as-side-btn:has-text("提交审批")')
await page.waitForTimeout(800)
const box = await page.evaluate(() => ({
  box: !!document.querySelector('.el-message-box'),
  title: document.querySelector('.el-message-box__title')?.textContent || '',
  text: document.querySelector('.el-message-box__message')?.textContent || '',
  buttons: [...document.querySelectorAll('.el-message-box button')].map((b) => (b.textContent || '').trim()),
}))
console.log('BOX', JSON.stringify(box))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-inspector-20261215/round-03-prompt.png' })
if (box.box) {
  await page.click('loc=css:.el-message-box__btns button:has-text("确认提交审批")')
  await page.waitForTimeout(2500)
  console.log('AFTER', JSON.stringify(await readFoot(), null, 2))
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-inspector-20261215/round-03-after.png' })
}
