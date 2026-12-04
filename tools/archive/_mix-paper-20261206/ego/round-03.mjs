// round-03.mjs — 切到「YINJIA-MES·测试库」(测试库有 PL2611180001 等真实混料单),
// 打开「混料记录」→ 点第一张单 → 抓 17 列纸面 + 截图
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')

// 用户菜单已在上一步点开;这里重新点开再点「测试库」
await page.evaluate(() => {
  const el = document.querySelector('.t-user-info')
  if (el) el.click()
})
await page.waitForTimeout(800)
const switched = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const target = [...document.querySelectorAll('.el-dropdown-menu__item, .el-menu--popup li, li')]
    .find((el) => txt(el) === 'YINJIA-MES·测试库')
  if (target) { target.click(); return true }
  return false
})
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

let state = await page.evaluate(() => ({
  hash: location.hash,
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
}))
console.log('after switch: ' + JSON.stringify(state))

// 回混料记录面板并取第一张单的纸面
await page.goto('http://127.0.0.1:8090/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4500)
const docs = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    count: txt(document.querySelector('.mr-side-count') || {}),
    docs: [...document.querySelectorAll('.mr-doc')].map(txt).slice(0, 8),
  }
})
console.log('docs: ' + JSON.stringify(docs, null, 2))

const picked = await page.evaluate(() => {
  const el = document.querySelector('.mr-doc')
  if (!el) return false
  el.click()
  return true
})
await page.waitForTimeout(3500)
const sheet = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rows = [...document.querySelectorAll('.mr-sheet tbody tr')]
  return {
    paperTitle: txt(document.querySelector('.mr-paper-title') || {}),
    paperCode: txt(document.querySelector('.mr-paper-code') || {}),
    headers: [...document.querySelectorAll('.mr-sheet thead th')].map(txt),
    rowCount: rows.length,
    firstRowCells: rows[0] ? [...rows[0].querySelectorAll('td')].map((td) => ({ text: txt(td), rowspan: td.getAttribute('rowspan') || '', cls: td.className })) : [],
    secondRowCells: rows[1] ? [...rows[1].querySelectorAll('td')].map(txt) : [],
    picked: txt(document.querySelector('.mr-picked') || {}),
  }
})
console.log('sheet: ' + JSON.stringify({ picked, sheet }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r03-test-panel.png', fullPage: false })
