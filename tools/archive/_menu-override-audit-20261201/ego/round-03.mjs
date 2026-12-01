// 第三轮:探明左栏 DOM 结构(不猜组件族)
const task = await taskSpace('qc-menu-fix-20261201')
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(4000)

const info = await page.evaluate(() => {
  const hit = [...document.querySelectorAll('*')].filter((el) => {
    const t = (el.textContent || '').replace(/\s+/g, ' ').trim()
    return t === '品质管理' && el.children.length <= 2
  })
  const first = hit[0]
  const chain = []
  let cur = first
  while (cur && chain.length < 6) {
    chain.push(`${cur.tagName.toLowerCase()}.${(cur.className || '').toString().split(/\s+/).filter(Boolean).join('.')}`)
    cur = cur.parentElement
  }
  return {
    hits: hit.length,
    chain,
    outer: first ? first.outerHTML.slice(0, 600) : null,
    navRoot: (() => {
      const n = document.querySelector('aside, [class*="left-nav"], [class*="sidebar"], [class*="nav"]')
      return n ? `${n.tagName.toLowerCase()}.${(n.className || '').toString()}` : null
    })(),
    allTexts: [...document.querySelectorAll('aside *, [class*="nav"] *')]
      .map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim())
      .filter((t) => t && t.length < 20)
      .slice(0, 60),
  }
})
console.log(JSON.stringify(info, null, 2))
