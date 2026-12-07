const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

// 硬刷新绕缓存(应用刚换过 jar,index.html 还在浏览器缓存里指向旧入口)
await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/panelx/list/PU_ORDER', { timeout: 90000 })
await page.waitForTimeout(9000)

const env = await page.evaluate(() => ({
  chunks: performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /assets\/index-.*\.js/.test(n)),
  inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder || '').filter(Boolean).slice(0, 10),
}))
console.log(JSON.stringify(env))

// 模糊搜索
const typed = await page.evaluate(() => {
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '') === '模糊搜索')
  if (!inp) return false
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, 'YJ-20261111-06')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))
  return true
})
console.log('typed=' + typed)
await page.waitForTimeout(4000)

const rail = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const r = document.querySelector('.doc-select-rail')
  if (!r) return { err: 'no rail' }
  const rows = [...r.querySelectorAll('tr')]
  const tr = rows.find((x) => txt(x).includes('YJ-20261111-06'))
  if (!tr) return { err: 'not found', rows: rows.map((x) => txt(x).slice(0, 30)).slice(0, 4) }
  tr.click()
  return { ok: true, count: rows.length }
})
console.log('rail=' + JSON.stringify(rail))
await page.waitForTimeout(3500)

const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y, { label: '打开分批送料' })
await page.waitForTimeout(4500)

const dlg = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('分批送料'))
  if (!d) return { err: 'no dialog', titles: [...document.querySelectorAll('.el-dialog__title')].map((t) => txt(t)) }
  const tables = [...d.querySelectorAll('.el-table')]
  return {
    title: txt(d.querySelector('.el-dialog__title')),
    headers: [...tables[0].querySelectorAll('.el-table__header th')].map((th) => txt(th)),
    rows: [...tables[0].querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => {
      const tag = tr.querySelector('.el-tag')
      return { tip: tag ? tag.getAttribute('title') || '' : '', cells: [...tr.querySelectorAll('td')].map((td) => txt(td)) }
    }),
  }
})
console.log(JSON.stringify(dlg, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-15-new-col.png' })
