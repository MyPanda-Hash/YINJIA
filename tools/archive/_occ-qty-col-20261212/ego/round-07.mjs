const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
console.log('box=' + JSON.stringify(box))
if (box) await page.mouse.click(box.x, box.y, { label: '打开生单菜单' })
await page.waitForTimeout(2000)

const menu = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 }
  const cands = [...document.querySelectorAll('div,ul,li,span')]
    .filter((el) => vis(el) && el.children.length <= 3 && /分批|暂收|生单/.test(txt(el)) && txt(el).length < 40)
  const uniq = []
  for (const el of cands) { const t = txt(el); if (!uniq.find((u) => u.t === t)) uniq.push({ t, cls: String(el.className).slice(0, 60), tag: el.tagName }) }
  return uniq.slice(0, 40)
})
console.log(JSON.stringify(menu, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-07-menu.png' })
