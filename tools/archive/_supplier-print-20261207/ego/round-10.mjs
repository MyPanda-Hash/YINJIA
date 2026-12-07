const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
await page.click('.tb-group', { label: 'open print menu' })
await page.waitForTimeout(1200)
console.log(JSON.stringify(await page.evaluate(() => ({
  hasGift: document.body.innerText.includes('合单送货单'),
  text: (document.querySelector('.tb-group')?.parentElement?.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
  popups: [...document.querySelectorAll('[class*="pop"], [class*="menu"], [class*="dropdown"]')].map((el) => ({ cls: el.className, text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160) })).filter((x) => x.text).slice(0, 10),
})), null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/_supplier-print-20261207/round-10.png' })
