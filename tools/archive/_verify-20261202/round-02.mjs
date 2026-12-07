const task = await taskSpace('verify-20261202')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const header = document.querySelector('header') || document.querySelector('.topbar') || document.querySelector('.tb') || document.body.firstElementChild
  return {
    headerCls: header && header.className,
    headerText: header && (header.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 400),
    headerHTML: header && header.outerHTML.slice(0, 1200),
  }
}), null, 2))
