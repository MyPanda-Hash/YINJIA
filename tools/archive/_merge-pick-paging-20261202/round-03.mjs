// round-03:找准工具栏「生单 ▼」那个元素(不是原生 button)
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const hits = [...document.querySelectorAll('*')]
    .filter((el) => (el.textContent || '').trim() === '生单' && el.children.length <= 2)
    .slice(0, 8)
    .map((el) => ({ tag: el.tagName, cls: el.className, html: el.outerHTML.slice(0, 220) }))
  const bar = document.querySelector('[class*="toolbar"], [class*="tool-bar"], [class*="tbar"]')
  return { hits, barHtml: bar ? bar.outerHTML.slice(0, 1200) : null }
})
console.log(JSON.stringify(info, null, 2))
