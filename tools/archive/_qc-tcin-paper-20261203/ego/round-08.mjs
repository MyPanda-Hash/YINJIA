// round-08: 找右栏「新增」到底是什么元素(不是 <button>)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0006', { timeout: 40000 })
await sleep(9000)

console.log('RAIL:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  // 找到含「新增」文字的最深元素
  const all = [...document.querySelectorAll('*')].filter((e) => txt(e) === '新增')
  const deepest = all[all.length - 1]
  if (!deepest) return { err: 'no 新增 text' }
  const chain = []
  let cur = deepest
  for (let i = 0; i < 6 && cur; i++) { chain.push({ tag: cur.tagName, cls: String(cur.className).slice(0, 70) }); cur = cur.parentElement }
  const rail = deepest.closest('[class*="rail"], [class*="side"], [class*="opts"], [class*="ops"]')
  return {
    chain,
    siblingTexts: rail ? [...rail.querySelectorAll('*')].filter((e) => e.children.length === 0).map(txt).filter(Boolean).slice(0, 30) : [],
    railCls: rail ? String(rail.className) : '',
    railHtml: rail ? rail.outerHTML.slice(0, 1200) : '',
  }
}, null), null, 1))
console.log('DONE')
