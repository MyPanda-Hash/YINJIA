const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
console.log(JSON.stringify(await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((el) => (el.textContent || '').includes('打印'))
  return { html: g ? g.outerHTML.slice(0, 1500) : null }
}), null, 2))
