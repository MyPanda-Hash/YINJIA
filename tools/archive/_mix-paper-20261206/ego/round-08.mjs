// round-08.mjs — 定位刚提交的 PL2612040001(先刷新列表,再按单号点选),抓纸面 11 格
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const before = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    count: txt(document.querySelector('.mr-side-count') || {}),
    nos: [...document.querySelectorAll('.mr-doc-no')].map(txt),
  }
})
console.log('before: ' + JSON.stringify(before))

// 点「查询」强制刷新(单号是刚提交的,列表可能还挂着上一页)
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('.mr-side-btns button')].find((b) => txt(b).includes('查询'))
  if (btn) btn.click()
})
await page.waitForTimeout(3000)

const afterRefresh = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    count: txt(document.querySelector('.mr-side-count') || {}),
    nos: [...document.querySelectorAll('.mr-doc-no')].map(txt),
  }
})
console.log('after refresh: ' + JSON.stringify(afterRefresh))

const hit = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const doc = [...document.querySelectorAll('.mr-doc')].find((el) => txt(el.querySelector('.mr-doc-no')) === 'PL2612040001')
  if (!doc) return false
  doc.click()
  return true
})
console.log('clicked new doc: ' + hit)
await page.waitForTimeout(3000)

const sheet = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rows = [...document.querySelectorAll('.mr-sheet tbody tr')]
  const first = rows[0] ? [...rows[0].querySelectorAll('td')] : []
  return {
    picked: txt(document.querySelector('.mr-picked') || ''),
    docCells: first.filter((td) => td.classList.contains('mr-doc-cell')).map((td) => txt(td)),
    rowspans: [...new Set(first.filter((td) => td.classList.contains('mr-doc-cell')).map((td) => td.getAttribute('rowspan')))],
    lines: rows.map((tr) => [...tr.querySelectorAll('.mr-line-cell')].map(txt)),
  }
})
console.log('sheet: ' + JSON.stringify(sheet, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r08-newdoc-panel.png' })
await page.evaluate(() => { const wrap = document.querySelector('.mr-paper-wrap'); if (wrap) wrap.scrollLeft = wrap.scrollWidth })
await page.waitForTimeout(700)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r08b-newdoc-right.png' })
