// 2026-12-08 round-03:每段各自一张卡(用户口径「每个展开应该是自己对应的,而不是合在一个大块里面」)
const OUT = 'C:/Users/Lenovo/ego/selfmade-photo-saved-list-20261208'

const task = await taskSpace('selfmade-photo-saved-list-20261208')
const page = task.page('p1')

async function restore() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
}

await page.goto('http://localhost:5173/#/panelx/list/MOBILE_SELFMADE_PHOTO', { timeout: 30000 })
await page.waitForTimeout(4500)
await restore()

// 每张"段卡"里的标题 + 它自己那几张单(证明是分开的卡,不是一个大块)
const read = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.sm-card-group')].map((el) => ({
    label: (el.querySelector('.sm-group-lab')?.textContent || '').trim(),
    num: (el.querySelector('.sm-group-num')?.textContent || '').trim(),
    sub: (el.querySelector('.sm-group-sub')?.textContent || '').replace(/\s+/g, ' ').trim(),
    tip: (el.querySelector('.sm-group-tip')?.textContent || '').trim(),
    docs: [...el.querySelectorAll('.sm-doc')].map((d) => (d.querySelector('.sm-doc-no')?.textContent || '').trim()),
    // 卡片盒子:标题条是不是这张卡自己的第一条
    hasOwnHeader: !!el.querySelector(':scope > .sm-group'),
    box: (() => { const r = el.getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width) } })(),
  }))
  return {
    hash: location.hash,
    sectionCards: cards.length,
    cards,
    // 兜底:整页一共几张单据卡(应等于各段之和)
    totalDocCards: document.querySelectorAll('.sm-doc').length,
  }
})
console.log(JSON.stringify(read, null, 2))
await page.screenshot({ path: OUT + '/round-03-sections.png', fullPage: true })

// 收起「待拍照」:只剩它自己的标题条(高度塌成一条),已完成那张卡原样在
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.sm-group')]
    .find((el) => (el.querySelector('.sm-group-lab')?.textContent || '').includes('待拍照'))
  if (g) g.click()
})
await page.waitForTimeout(700)
const collapsed = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.sm-card-group')].map((el) => ({
    label: (el.querySelector('.sm-group-lab')?.textContent || '').trim(),
    tip: (el.querySelector('.sm-group-tip')?.textContent || '').trim(),
    docs: [...el.querySelectorAll('.sm-doc')].map((d) => (d.querySelector('.sm-doc-no')?.textContent || '').trim()),
    boxH: Math.round(el.getBoundingClientRect().height),
  })),
}))
console.log(JSON.stringify(collapsed, null, 2))
await page.screenshot({ path: OUT + '/round-03-collapsed.png', fullPage: true })

// 展开「已拍照完成」:它自己的卡里出现它自己的单,待拍照仍是收起状态
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.sm-group')]
    .find((el) => (el.querySelector('.sm-group-lab')?.textContent || '').includes('已拍照完成'))
  if (g) g.click()
})
await page.waitForTimeout(700)
const both = await page.evaluate(() => ({
  cards: [...document.querySelectorAll('.sm-card-group')].map((el) => ({
    label: (el.querySelector('.sm-group-lab')?.textContent || '').trim(),
    tip: (el.querySelector('.sm-group-tip')?.textContent || '').trim(),
    docs: [...el.querySelectorAll('.sm-doc')].map((d) => (d.querySelector('.sm-doc-no')?.textContent || '').trim()),
  })),
}))
console.log(JSON.stringify(both, null, 2))
await page.screenshot({ path: OUT + '/round-03-done-expanded.png', fullPage: true })

await task.finish({ keep: [] })
