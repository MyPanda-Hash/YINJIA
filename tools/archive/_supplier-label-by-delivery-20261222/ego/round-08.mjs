const task = await useTaskSpace('supplier-label-by-delivery-20261222')
const page = task.page('p1')
await page.keyboard.press('Escape')
await page.waitForTimeout(800)
const info = await page.evaluate(() => {
  const matches = []
  for (const el of document.querySelectorAll('*')) {
    if (el.children.length === 0 && (el.textContent || '').includes('PO-2026-11-0014')) {
      let p = el
      const chain = []
      for (let i = 0; i < 4 && p; i++) { chain.push(p.className || p.tagName); p = p.parentElement }
      matches.push({ text: (el.textContent || '').trim(), chain, html: (el.parentElement?.outerHTML || '').slice(0, 300) })
      if (matches.length >= 5) break
    }
  }
  return { count: matches.length, matches }
})
console.log(JSON.stringify(info, null, 2))
