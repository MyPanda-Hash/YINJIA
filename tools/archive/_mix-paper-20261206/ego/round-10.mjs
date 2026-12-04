// round-10.mjs — 滚到手机端「工艺参数」卡片,截图取证(四个手填格 + 说明)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(500)
const scrolled = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.mp-card')]
  const card = cards.find((el) => (el.textContent || '').includes('工艺参数'))
  if (!card) return false
  card.scrollIntoView({ block: 'center' })
  return true
})
await page.waitForTimeout(900)
console.log('scrolled to param card: ' + scrolled)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r10-mobile-params.png' })
