const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

// 先看当前工厂
const before = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && /测试库|^YINJIA-MES$/.test(txt(x)))
  return el ? txt(el) : '(未找到工厂标识)'
})
console.log('factory现在=' + before)

// 关掉可能开着的对话框
await page.keyboard.press('Escape')
await page.waitForTimeout(800)

// 打开工厂下拉,选「YINJIA-MES」(正式库)
const box = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && /测试库|^YINJIA-MES$/.test(txt(x)))
  if (!el) return null
  const b = el.getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, text: txt(el) }
})
console.log('box=' + JSON.stringify(box))
if (box) await page.mouse.click(box.x, box.y, { label: '打开工厂下拉' })
await page.waitForTimeout(1200)

const items = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 }
  return [...document.querySelectorAll('.el-dropdown-menu__item, li')].filter(vis).map((el) => {
    const b = el.getBoundingClientRect()
    return { t: txt(el), x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }).filter((o) => /YINJIA|测试库/.test(o.t))
})
console.log('items=' + JSON.stringify(items))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-09-factory.png' })
