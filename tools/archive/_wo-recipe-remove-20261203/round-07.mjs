const task = await taskSpace('wol-recipe-remove-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/prod/plan/workOrderList', { timeout: 40000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('.wol-page button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim())
  return {
    hash: location.hash,
    countText: (document.querySelector('.wol-count') || {}).textContent,
    hasRecipeButton: buttons.includes('获取混料配方'),
    buttons,
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-recipe-remove-20261203/round-07-8090.png', fullPage: false })
console.log('screenshot saved')
await task.finish({ keep: [] })
