const task = await useTaskSpace('shipnote-print-20261217')
const page = task.page('p1')
const els = await page.evaluate(() => {
  const out = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, null)
  let n
  while ((n = walker.nextNode())) {
    const txt = (n.innerText || '').replace(/\s+/g, ' ').trim()
    if (txt === '打印' || txt === '▼' || txt === '打印 ▼') {
      const r = n.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) out.push({ tag: n.tagName, cls: String(n.className).slice(0, 160), text: txt, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) })
    }
  }
  return out.slice(0, 30)
})
console.log(JSON.stringify(els, null, 2))
