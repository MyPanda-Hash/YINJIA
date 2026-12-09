// round-07:手机「已完成」列表 + 打开已提交单(只读)看配料批次号/第几锅
const task = await taskSpace('mix-batch-20261209')
const page = await task.newPage()
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN', { timeout: 30000 })
await page.waitForTimeout(3500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
// 展开「已完成」
await page.evaluate(() => {
  const heads = [...document.querySelectorAll('.mm-grp-head')]
  const done = heads.find((h) => (h.textContent || '').includes('已完成'))
  if (done) done.click()
})
await page.waitForTimeout(1200)
out.list = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.mm-doc.is-done')].map((c) => (c.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 5),
}))
// 点第一张已完成 → 只读单据页
await page.evaluate(() => { const c = document.querySelector('.mm-doc.is-done'); if (c) c.click() })
await page.waitForTimeout(3000)
out.doc = await page.evaluate(() => ({
  head: ([...document.querySelectorAll('.mp-card')][0] || {}).innerText || '',
  ro: (document.querySelector('.mp-ro') || {}).innerText || '',
  foot: (document.querySelector('.mp-foot') || {}).innerText || '',
}))
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-07.png', fullPage: true })
await task.finish({ keep: [] })
