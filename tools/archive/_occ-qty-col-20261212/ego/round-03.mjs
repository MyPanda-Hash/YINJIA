const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')

await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))
  }
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '') === '模糊搜索')
  if (inp) setVal(inp, 'YJ-20261111-06')
})
await page.waitForTimeout(3000)

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rows = [...document.querySelectorAll('.el-table__body-wrapper tbody tr')]
  return {
    rowCount: rows.length,
    rows: rows.map((r) => ({
      text: txt(r).slice(0, 160),
      buttons: [...r.querySelectorAll('button')].map((b) => txt(b)).filter(Boolean),
    })),
  }
})
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-03-search.png' })
