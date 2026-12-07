const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((el) => (el.textContent || '').includes('打印'))
  if (g) {
    const main = g.querySelector('.tb-main') || g
    main.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    main.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    main.click()
  }
})
await page.waitForTimeout(1500)
console.log(JSON.stringify(await page.evaluate(() => {
  const hits = [...document.querySelectorAll('body *')].filter((el) => (el.textContent || '').trim() === '合单送货单')
  const menus = [...document.querySelectorAll('[class*="tb-menu"], [class*="act-menu"], .tb-drop, .idx-menu, .tb-pop')].map((el) => ({ cls: el.className, text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200) }))
  return {
    menuHits: hits.length,
    hitClasses: hits.slice(0, 5).map((el) => el.className),
    menus,
    hasGift: document.body.innerText.includes('合单送货单'),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-09.png' })
