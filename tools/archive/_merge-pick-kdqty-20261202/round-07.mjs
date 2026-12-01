// round-07:点开「生单 ▼」分组 → 点「合单生单」→ 读选单弹窗表头与数据行
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.evaluate(() => { location.hash = '#/panelx/list/PU_ORDER' })
await page.waitForTimeout(6000)

const step = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const group = [...document.querySelectorAll('.tb-group')].find((g) => txt(g).startsWith('生单'))
  if (!group) return { err: 'no tb-group' }
  // 点右侧的小三角 = 展开动作清单(点主按钮会直接走默认动作)
  const caret = group.querySelector('.tb-caret, .tb-arrow, i')
  ;(caret || group).click()
  await sleep(900)
  const all = [...document.querySelectorAll('body *')]
    .filter((el) => txt(el) === '合单生单')
    .map((el) => ({ tag: el.tagName, cls: typeof el.className === 'string' ? el.className.slice(0, 60) : '' }))
  const mergeEl = [...document.querySelectorAll('body *')].find((el) => txt(el) === '合单生单')
  if (mergeEl) mergeEl.click()
  await sleep(2000)
  return { caretFound: !!caret, mergeCandidates: all, clicked: !!mergeEl }
})
console.log('step: ' + JSON.stringify(step, null, 2))

await page.waitForTimeout(6000)
const dlg = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
  if (!box) return { err: 'dialog not open', meta: [...document.querySelectorAll('.el-overlay')].map((d) => txt(d).slice(0, 80)) }
  const table = box.querySelector('.el-table')
  const headers = table ? [...table.querySelectorAll('.el-table__header th')].map(txt) : []
  const rows = table
    ? [...table.querySelectorAll('.el-table__body tbody tr')].slice(0, 3).map((tr) => [...tr.querySelectorAll('td')].map(txt))
    : []
  const qtyCells = table
    ? [...table.querySelectorAll('.el-table__body tbody tr')].slice(0, 3).map((tr) => {
        const tds = [...tr.querySelectorAll('td')]
        const cell = tds.find((td) => td.querySelector('.mpd-over, .mpd-kd-fallback, span[title]'))
        const span = cell ? cell.querySelector('span') : null
        return span ? { text: (span.textContent || '').trim(), title: span.getAttribute('title'), cls: span.className } : null
      })
    : []
  return { headers, rows, qtyCells, footer: txt(box.querySelector('.mpd-pager') || {}) }
})
console.log('dialog: ' + JSON.stringify(dlg, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-07.png' })
console.log('shot saved')
