const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

await page.keyboard.press('Escape')
await page.waitForTimeout(800)

// 搜索
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))
  }
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '') === '模糊搜索')
  if (inp) setVal(inp, 'YJ-20261111-06')
})
await page.waitForTimeout(3000)

// 点左栏那一行
const rowBox = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rail = document.querySelector('.doc-select-rail')
  if (!rail) return null
  const tr = [...rail.querySelectorAll('tr')].find((r) => txt(r).includes('YJ-20261111-06'))
  if (!tr) return null
  tr.click()
  const b = tr.getBoundingClientRect()
  return { x: b.x + 40, y: b.y + b.height / 2 }
})
console.log('row=' + JSON.stringify(rowBox))
if (rowBox) await page.mouse.click(rowBox.x, rowBox.y, { label: '选中采购订单 YJ-20261111-06' })
await page.waitForTimeout(3000)

const curDoc = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const el = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && /^YJ-\d{8}-\d+$/.test(txt(x)))
  return el ? txt(el) : '(未找到)'
})
console.log('当前单据=' + curDoc)

// 点生单
const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y, { label: '打开分批送料对话框' })
await page.waitForTimeout(3500)

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('分批送料'))
  if (!dlg) return { err: 'no dialog', titles: [...document.querySelectorAll('.el-dialog__title')].map((t) => txt(t)) }
  return {
    title: txt(dlg.querySelector('.el-dialog__title')),
    rows: [...dlg.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => {
      const tag = tr.querySelector('.el-tag')
      return { tip: tag ? (tag.getAttribute('title') || '') : '', cells: [...tr.querySelectorAll('td')].map((td) => txt(td)) }
    }),
  }
})
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-13-prod-dialog.png' })
