const task = await taskSpace('tcin-date-default-20261204')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail') || document.querySelector('.dsr') || document.body
  const rows = [...rail.querySelectorAll('*')].filter((el) => el.children.length === 0 && (el.textContent || '').includes('TCI-'))
  return {
    railClass: rail.className,
    railHtml: rail.outerHTML.slice(0, 1600),
    hits: rows.map((el) => ({ tag: el.tagName, cls: el.className, text: (el.textContent || '').trim() })),
  }
})
console.log(JSON.stringify(info, null, 2))
