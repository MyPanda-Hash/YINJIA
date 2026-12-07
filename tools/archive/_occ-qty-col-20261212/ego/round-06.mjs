const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const all = [...document.querySelectorAll('*')].filter((el) => el.children.length === 0 && txt(el) === 'YJ-20261111-06')
  return all.map((el) => {
    const chain = []
    let p = el
    for (let i = 0; i < 6 && p; i++) { chain.push(p.tagName + '.' + String(p.className).split(' ').slice(0, 3).join('.')); p = p.parentElement }
    return { chain: chain.join(' < '), rowText: txt(el.closest('tr') || {}).slice(0, 120) }
  })
})
console.log(JSON.stringify(out, null, 2))
