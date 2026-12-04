// 第 8 轮:探「生单」这个下拉触发器的真实结构
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
const info = await page.evaluate(() => {
  const span = [...document.querySelectorAll('span.act-name')].find((s) => (s.textContent || '').trim() === '生单')
  if (!span) return { found: false }
  const chain = []
  let el = span
  for (let i = 0; i < 6 && el; i++) {
    chain.push({ tag: el.tagName, cls: el.className, role: el.getAttribute?.('role'), haspopup: el.getAttribute?.('aria-haspopup') })
    el = el.parentElement
  }
  return { found: true, chain }
})
console.log(JSON.stringify(info, null, 2))
