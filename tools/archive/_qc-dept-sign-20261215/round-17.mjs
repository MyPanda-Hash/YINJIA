const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const el = document.querySelector('.q-dept-sign')
  const cs = getComputedStyle(el)
  const rect = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  return {
    display: cs.display, dir: cs.flexDirection, wrap: cs.flexWrap, width: cs.width,
    parent: { display: getComputedStyle(el.parentElement).display, rect: rect(el.parentElement), html: el.parentElement.outerHTML.slice(0, 600) },
    selfRect: rect(el),
    children: [...el.children].map((c) => ({ tag: c.tagName, cls: c.className, text: (c.textContent || '').slice(0, 20), rect: rect(c), display: getComputedStyle(c).display, width: getComputedStyle(c).width })),
    textNodes: [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent),
  }
})
console.log(JSON.stringify(info, null, 2))
