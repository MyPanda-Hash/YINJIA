// round-06: 修完「值折行把标签顶下去」后复看：录入页标识卡预览 + 查询页弹窗。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(3000)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const byPh = (kw) => ins.find((i) => (i.placeholder || '').includes(kw))
  setVal(byPh('BK1-D/10'), 'BK1-D/10')
  setVal(byPh('261025'), '261025')
  setVal(byPh('25.5'), '12.5')
})
await page.waitForTimeout(2000)
const scrolled = await page.evaluate(() => {
  let el = document.querySelector('.sme-page')
  const out = []
  while (el) {
    if (el.scrollWidth > el.clientWidth + 4) { el.scrollLeft = el.scrollWidth; out.push({ cls: String(el.className || '').slice(0, 40), sl: el.scrollLeft }) }
    el = el.parentElement
  }
  return out
})
console.log(JSON.stringify(scrolled))
await page.waitForTimeout(600)
await page.screenshot({ path: DIR + '/round-06-entry-card.png' })

// 长材料名（8 个汉字）也验一次折行不打架
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  setVal(ins.find((i) => (i.placeholder || '').includes('BK1-D/10')), '八水合氧氯化锆')
})
await page.waitForTimeout(1500)
const cardInfo = await page.evaluate(() => {
  const el = document.querySelector('.sme-card')
  const rows = [...el.querySelectorAll('.sme-card-row')].map((r) => {
    const k = r.querySelector('.k').getBoundingClientRect()
    const v = r.querySelector('.v').getBoundingClientRect()
    return { kText: r.querySelector('.k').textContent, vText: r.querySelector('.v').textContent, kTop: Math.round(k.top), vTop: Math.round(v.top) }
  })
  return { rows, cardH: Math.round(el.getBoundingClientRect().height) }
})
console.log(JSON.stringify(cardInfo, null, 2))
await page.screenshot({ path: DIR + '/round-06-entry-longname.png' })
