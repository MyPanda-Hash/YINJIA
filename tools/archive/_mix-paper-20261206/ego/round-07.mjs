// round-07.mjs — 电脑端「混料记录」:选中刚提交的 PL2612040001,核对纸面 17 列取值(图1 要求逐格对)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

// 点第一张单(最新)
const list = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const docs = [...document.querySelectorAll('.mr-doc')]
  return { count: docs.length, first: docs[0] ? txt(docs[0]) : '', firstNo: docs[0] ? txt(docs[0].querySelector('.mr-doc-no')) : '' }
})
await page.evaluate(() => { const el = document.querySelector('.mr-doc'); if (el) el.click() })
await page.waitForTimeout(3000)

const sheet = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rows = [...document.querySelectorAll('.mr-sheet tbody tr')]
  const first = rows[0] ? [...rows[0].querySelectorAll('td')] : []
  return {
    headers: [...document.querySelectorAll('.mr-sheet thead th')].map(txt),
    // 单据级 11 格(左四 + 右七),顺序与纸面一致
    docCells: first.filter((td) => td.classList.contains('mr-doc-cell')).map((td) => txt(td)),
    rowspans: [...new Set(first.filter((td) => td.classList.contains('mr-doc-cell')).map((td) => td.getAttribute('rowspan')))],
    lines: rows.map((tr) => [...tr.querySelectorAll('.mr-line-cell')].map(txt)),
  }
})
console.log(JSON.stringify({ list, sheet }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r07-newdoc-panel.png' })

// 横向滚到最右,把右七列(工艺参数 + 签字)也截一张
await page.evaluate(() => {
  const wrap = document.querySelector('.mr-paper-wrap')
  if (wrap) wrap.scrollLeft = wrap.scrollWidth
})
await page.waitForTimeout(600)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r07b-newdoc-right.png' })
