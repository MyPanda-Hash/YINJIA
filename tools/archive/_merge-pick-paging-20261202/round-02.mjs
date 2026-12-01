// round-02:诊断 —— 现在页面在哪、登录态如何、列表出来没有
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')
console.log(JSON.stringify({
  url: await page.url(),
  title: await page.title(),
}, null, 2))
const info = await page.evaluate(() => ({
  hash: location.hash,
  hasLoginInput: !!document.querySelector('input[placeholder*="账号"]'),
  bodyText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 600),
  btnCount: document.querySelectorAll('button').length,
  btns: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 50),
}))
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-02.png' })
