const task = await useTaskSpace('qc-inspector-20261215')
const page = task.page('p1')
const before = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('tr')]
  const foot = [...document.querySelectorAll('.qr-foot-table td.qr-value')].map((x) => x.textContent.trim())
  return { hash: location.hash, activeDoc: (document.querySelector('.as-doc-no, .doc-no')?.textContent || '').trim(), foot }
})
console.log('BEFORE', JSON.stringify(before))
const receipt = await page.click('loc=css:.as-side-btn:has-text("新增")')
console.log('CLICK', JSON.stringify({ dialog: receipt?.dialog || null, popups: receipt?.popups || [] }))
await page.waitForTimeout(2500)
const after = await page.evaluate(() => {
  const foot = [...document.querySelectorAll('.qr-foot-table td.qr-value')].map((x) => x.textContent.trim())
  const status = [...document.querySelectorAll('.el-tag, .as-status, .status-tag')].map((x) => x.textContent.trim()).filter(Boolean).slice(0, 10)
  const docNo = [...document.querySelectorAll('*')].filter((el) => el.children.length === 0 && /JYSJ-\d{4}-\d{2}-\d{4}/.test(el.textContent || '')).map((el) => el.textContent.trim())
  return { hash: location.hash, foot, status, docNo, body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400) }
})
console.log('AFTER', JSON.stringify(after, null, 2))
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.waitForTimeout(500)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-inspector-20261215/round-02.png' })
