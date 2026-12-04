const task = await taskSpace('mix-scan-card-removal-20261208')
const page = task.page('p1')
// 展开「已完成」组,看每一行上是不是有「去称重 / 打半成品标」+「补打标识卡」两颗按钮
const heads = await page.evaluate(() => [...document.querySelectorAll('.mm-grp-head')].map((el, i) => ({ i, text: (el.innerText || '').replace(/\s+/g, ' ').trim() })))
console.log(JSON.stringify(heads, null, 2))
await page.evaluate(() => {
  const done = [...document.querySelectorAll('.mm-grp-head')].find((el) => (el.innerText || '').includes('已完成'))
  if (done) done.click()
})
await page.waitForTimeout(1500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('.mm-doc.is-done')].map((el) => ({
    no: (el.querySelector('.mm-doc-no')?.innerText || '').trim(),
    meta: (el.querySelector('.mm-doc-l4')?.innerText || '').replace(/\s+/g, ' ').trim(),
    buttons: [...el.querySelectorAll('.mm-doc-l5 button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()),
    hint: (el.querySelector('.mm-reprint-hint')?.innerText || '').trim(),
  })),
  hasCard: document.body.innerText.includes('打开待称重'),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-scan-card-removal-20261208/round-02.png' })
