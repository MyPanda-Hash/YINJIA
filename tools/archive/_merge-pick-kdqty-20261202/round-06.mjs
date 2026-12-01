// round-06:找「生单」入口的真实 DOM(可能是 div/span 而不是 button)
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.evaluate(() => { location.hash = '#/panelx/list/PU_ORDER' })
await page.waitForTimeout(6000)
const info = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const hits = []
  for (const el of document.querySelectorAll('body *')) {
    const t = txt(el)
    if (!t || t.length > 12) continue
    if (t === '生单' || t.startsWith('生单')) {
      const cls = typeof el.className === 'string' ? el.className : ''
      hits.push({ tag: el.tagName, cls: cls.slice(0, 80), text: t, kids: el.children.length })
    }
  }
  return hits.slice(0, 20)
})
console.log(JSON.stringify(info, null, 2))
