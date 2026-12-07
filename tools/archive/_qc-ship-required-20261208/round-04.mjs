const task = await taskSpace(32)
const page = task.page('p1')
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.click('div.as-side-btn.primary', { label: '点击保存' })
await page.waitForTimeout(1800)
const out = await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  return {
    boxText: box ? (box.innerText || '').replace(/\s+/g, ' ').trim() : '',
    boxTitle: box ? (box.querySelector('.el-message-box__title')?.innerText || '').trim() : '',
    items: [...document.querySelectorAll('.el-message-box__message li')].map((li) => (li.innerText || '').trim()),
    confirms: [...document.querySelectorAll('.el-message-box__btns button')].map((b) => (b.innerText || '').trim()),
    toast: [...document.querySelectorAll('.el-message')].map((m) => (m.innerText || '').replace(/\s+/g, ' ').trim()),
  }
})
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-ship-required-20261208/save-blocked.png' })
