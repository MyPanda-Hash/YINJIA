// round-41.mjs — 复核「可以搜索 + 可以展开」:展开左栏(430px,单号/产品名不再截断)+ 关键字搜索
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(500)

// ① 展开
const beforeW = await page.evaluate(() => Math.round(document.querySelector('.mr-side').getBoundingClientRect().width))
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('.mr-side-expand')].find((b) => txt(b).includes('展开'))
  if (btn) btn.click()
})
await page.waitForTimeout(700)
const afterW = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const side = document.querySelector('.mr-side')
  const sub = document.querySelector('.mr-doc-sub')
  return {
    width: Math.round(side.getBoundingClientRect().width),
    overflowPx: side.scrollWidth - side.clientWidth,
    subWhiteSpace: sub ? getComputedStyle(sub).whiteSpace : '',
    subText: txt(sub || {}),
    expandBtn: txt(document.querySelector('.mr-side-expand') || {}),
    localStorage: localStorage.getItem('mes_mixRecord_sideWide'),
  }
})
console.log('展开: ' + JSON.stringify({ beforeW, afterW }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r41-side-wide.png' })

// ② 搜索(回车即查)
const searched = await page.evaluate(async () => {
  const input = document.querySelector('.mr-side-filter input')
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setVal.call(input, 'PL2611')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }))
  return true
})
await page.waitForTimeout(2500)
const list = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    count: txt(document.querySelector('.mr-side-count') || {}),
    nos: [...document.querySelectorAll('.mr-doc-no')].map(txt),
    firstSub: txt(document.querySelector('.mr-doc-sub') || {}),
  }
})
console.log('搜索 PL2611: ' + JSON.stringify({ searched, list }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r41-searched.png' })

// ③ 清空关键字 → 复位,并收起
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const reset = [...document.querySelectorAll('.mr-side-btns button')].find((b) => txt(b).includes('重置'))
  if (reset) reset.click()
})
await page.waitForTimeout(2000)
const afterReset = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return { count: txt(document.querySelector('.mr-side-count') || {}), keyword: (document.querySelector('.mr-side-filter input') || {}).value }
})
console.log('重置后: ' + JSON.stringify(afterReset))
