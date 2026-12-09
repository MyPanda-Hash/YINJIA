// round-04:关掉遗留下来的 vite 报错遮罩(别人正在改的文件,与本改动无关),再开「打印 ▼ → 打印订单无金额」
const task = await taskSpace(16)
const page = task.page('p1')
await page.keyboard.press('Escape')
await page.waitForTimeout(800)
console.log('overlay after esc:', await page.evaluate(() => !!document.querySelector('vite-error-overlay')))
// 打印组的下拉箭头
const opened = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((el) => (el.querySelector('.tb-main .act-name') || {}).textContent === '打印')
  if (!g) return false
  const caret = g.querySelector('.tb-caret')
  if (!caret) return false
  caret.click()
  return true
})
await page.waitForTimeout(600)
const items = await page.evaluate(() => [...document.querySelectorAll('.tb-menu .ctx-item')].map((i) => (i.textContent || '').trim()))
console.log(JSON.stringify({ opened, items }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-print-remark-20261215/round-04-printmenu.png' })
