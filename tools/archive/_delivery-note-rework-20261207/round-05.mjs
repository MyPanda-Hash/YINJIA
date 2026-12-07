const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const span = [...document.querySelectorAll('span.act-name')].find((e) => (e.textContent || '').trim() === '打印')
  const chain = []
  let p = span
  for (let i = 0; i < 6 && p; i++) {
    chain.push({ tag: p.tagName, cls: String(p.className), html: (p.outerHTML || '').slice(0, 320) })
    p = p.parentElement
  }
  return chain
})
console.log(JSON.stringify(info, null, 1))
