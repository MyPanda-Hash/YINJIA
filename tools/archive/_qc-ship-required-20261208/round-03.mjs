const task = await taskSpace(32)
const page = task.page('p1')
const found = await page.evaluate(() => {
  const hits = [...document.querySelectorAll('div,button,span,a')].filter((el) => {
    const t = (el.textContent || '').replace(/\s+/g, ' ').trim()
    return t === '保存'
  })
  return hits.map((el) => ({ tag: el.tagName, cls: el.className, text: el.textContent.trim() }))
})
console.log(JSON.stringify(found, null, 2))
