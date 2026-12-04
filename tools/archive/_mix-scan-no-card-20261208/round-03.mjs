const task = await taskSpace('mix-scan-card-removal-20261208')
const page = task.page('p1')
// 按手机竖屏渲染(390×844),看现场真实版面
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN?mobile=1', { timeout: 40000 })
await page.waitForTimeout(5000)
await page.evaluate(() => {
  const done = [...document.querySelectorAll('.mm-grp-head')].find((el) => (el.innerText || '').includes('已完成'))
  if (done) done.click()
})
await page.waitForTimeout(1200)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const before = await page.evaluate(() => ({
  cardTitles: [...document.querySelectorAll('.mm-card .mm-sec')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
  firstRowButtons: [...document.querySelectorAll('.mm-doc.is-done')].slice(0, 2).map((el) =>
    [...el.querySelectorAll('.mm-doc-l5 button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim())),
  anyCardText: document.body.innerText.includes('半成品称重 · 打标'),
}))
console.log('BEFORE ' + JSON.stringify(before, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-scan-card-removal-20261208/round-03-mobile-list.png' })

// 点第一行的「去称重 / 打半成品标」→ 应进这一单的称重页(流程内,不是另一张清单)
await page.evaluate(() => {
  const row = document.querySelector('.mm-doc.is-done')
  const btn = row && [...row.querySelectorAll('.mm-doc-l5 button')].find((b) => (b.innerText || '').includes('去称重'))
  if (btn) btn.click()
})
await page.waitForTimeout(4500)
const after = await page.evaluate(() => ({
  hash: location.hash,
  title: (document.querySelector('.sd-title')?.innerText || '').trim(),
  docNo: (document.querySelector('.sd-sub2')?.innerText || '').trim(),
  hasScaleCard: !!document.querySelector('.sd-scale'),
  hasMixDocBtn: !!document.querySelector('.sd-ro-btn'),
}))
console.log('AFTER ' + JSON.stringify(after, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-scan-card-removal-20261208/round-03-mobile-weigh.png' })
